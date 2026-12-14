import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUi } from '@/lib/ui'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, ArrowUpRight, FileText, Languages, PlayCircle, Presentation } from 'lucide-react'
import { DRIVE, LIVE, MEDIA } from '@/lib/links'
import { usePitch } from '@/components/Pitch'
import { api, pageUrl, setDprCid, type DprRow, type Observation, type Overlay, type ReviewData, type StoryCam } from '@/lib/api'
import { useStore } from '@/lib/store'
import { int } from '@/lib/fmt'
import { Mark } from '@/components/Shell'
import { SevGlyph } from '@/components/Severity'
import { TWINS } from '@/twins/kinds'
import { BuiltFor, Problem, Scan } from './landing/Story'

const TwinView = lazy(() => import('@/twin/TwinView').then(m => ({ default: m.TwinView })))

type T = (en: string, hi: string) => string
const CID = 'nh275', CH = 58720, RULE = 'TEC-07'
const RANGE: [number, number] = [57900, 59540]
const OVERLAYS: Overlay[] = [
  { id: 'where', type: 'marker', ch: CH, offset: -16, text: 'Vehicular underpass, 58+720', tone: 'neutral' },
  { id: 'found', type: 'marker', ch: CH - 14, offset: -18, text: 'Schedule B says 5.0 m', tone: 'bad' },
  { id: 'need', type: 'marker', ch: CH + 16, offset: -18, text: 'IRC:SP:84 asks for 5.5 m', tone: 'good' },
]
const SHOTS: { cam: StoryCam; show: string[]; light: 'day' | 'dusk' }[] = [
  { cam: { ch: CH, view: 'high', dist: 1.15 }, show: [], light: 'dusk' },
  { cam: { ch: CH - 120, view: 'oblique', dist: 0.9 }, show: ['where'], light: 'dusk' },
  { cam: { ch: CH, view: 'close', dist: 0.75 }, show: ['found', 'need'], light: 'day' },
  { cam: { ch: CH + 60, view: 'side', dist: 0.5 }, show: ['need'], light: 'day' },
]

const rise = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as const } }
const WRAP = 'mx-auto w-full max-w-[1320px] px-5 sm:px-10'
const H2 = 'max-w-[15em] text-balance text-[clamp(30px,4.2vw,52px)] font-semibold leading-[1.06] tracking-[-0.03em]'

export default function Landing() {
  const [hi, setHi] = useState(() => { try { return localStorage.getItem('pramaan.lang') === 'hi' } catch { return false } })
  const t: T = (en, h) => (hi ? h : en)
  const flip = () => { setHi(!hi); try { localStorage.setItem('pramaan.lang', hi ? 'en' : 'hi') } catch { /* private window */ } }
  const [dprs, setDprs] = useState<DprRow[] | null>(null)
  const [review, setReview] = useState<ReviewData | null>(null)
  const [bench, setBench] = useState<{ overall_recall: number; total_trials: number; located_rate: number } | null>(null)
  useEffect(() => {
    document.title = 'PRAMAAN · DPR appraisal and digital twins'
    api.dprs().then(setDprs).catch(() => {})
    api.review(CID).then(setReview).catch(() => {})
    api.benchmark().then(setBench).catch(() => {})
  }, [])
  const scroller = useRef<HTMLDivElement>(null)
  const sum = (f: (d: DprRow) => number) => (dprs ? dprs.reduce((a, d) => a + f(d), 0) : null)
  const finding = review?.observations.find(o => o.rule_id === RULE)

  return (
    <div ref={scroller} lang={hi ? 'hi' : 'en'} className="relative h-full overflow-y-auto overflow-x-hidden bg-paper text-ink">
      <header className="pointer-events-none sticky top-0 z-40 h-0">
        <div className="flex items-start justify-between gap-3 p-3 sm:p-4">
          <div className="plate pointer-events-auto flex h-10 items-center gap-2.5 px-3"><Mark size={22} /><span className="text-[15px] font-bold tracking-[0.01em]">PRAMAAN</span><span className="hidden text-[13px] text-ink-3 sm:inline">{t('DPR appraisal', 'डीपीआर मूल्यांकन')}</span></div>
          <div className="pointer-events-auto flex gap-2">
            <button onClick={flip} className="plate flex h-10 items-center gap-2 px-3 text-[13.5px] font-medium hover:bg-sheet"><Languages size={16} /> {hi ? 'English' : 'हिन्दी'}</button>
            <Link to="/app" className="flex h-10 items-center gap-2 rounded-sm bg-ink px-4 text-[13.5px] font-semibold text-sheet no-underline hover:bg-night-2">{t('Open the app', 'ऐप खोलें')} <ArrowRight size={15} /></Link>
          </div>
        </div>
      </header>

      <Hero t={t} scroller={scroller} />

      <main className="relative z-10 bg-paper">
        <Problem t={t} dprs={dprs} review={review} cid={CID} scroller={scroller} />
        <Scan t={t} review={review} cid={CID} scroller={scroller} />
        <section className={`${WRAP} py-16 sm:py-24`}>
          <dl className="grid grid-cols-2 border-t border-rule-2 lg:grid-cols-4">
            {([[sum(d => d.pages), t('pages read', 'पृष्ठ पढ़े गए')], [sum(d => d.checks), t('checks run', 'जाँचें की गईं')], [sum(d => d.findings), t('findings, each with its source', 'निष्कर्ष, हर एक स्रोत सहित')], [review?.rules.length ?? null, t('rules, all explainable', 'नियम, सभी स्पष्ट')]] as const).map(([v, l], i) => (
              <div key={i} className={`pt-6 ${i % 2 ? 'border-l border-rule-2 pl-6' : 'pr-6'} ${i === 2 ? 'lg:border-l lg:border-rule-2 lg:pl-6' : ''}`}><dd className="font-mono text-[clamp(32px,4.5vw,56px)] leading-none tracking-[-0.05em]">{v === null ? '…' : int(v)}</dd><dt className="mt-3 pb-4 text-[15px] font-medium">{l}</dt></div>
            ))}
          </dl>
          <p className="mt-2 text-[13px] text-ink-3">{t('Across nine demonstration DPRs. PRAMAAN generated them on real road alignments; they are not NHAI documents.', 'नौ प्रदर्शन डीपीआर पर। ये वास्तविक मार्गों पर PRAMAAN द्वारा बनाए गए हैं; ये एनएचएआई के दस्तावेज़ नहीं हैं।')}</p>
        </section>

        <Finding t={t} o={finding} />
        <Checks t={t} review={review} />
        <Twins t={t} />
        <Network t={t} dprs={dprs} />

        <section className="bg-night py-20 text-paper sm:py-28">
          <div className={WRAP}>
            <motion.h2 {...rise} className={H2}>{t('We break DPRs on purpose, then count what we catch.', 'हम जानबूझकर त्रुटियाँ डालते हैं, फिर गिनते हैं कि कितनी पकड़ीं।')}</motion.h2>
            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {([[bench ? `${(bench.overall_recall * 100).toFixed(1)}%` : '…', t(`of ${bench?.total_trials ?? ''} planted errors caught`, `${bench?.total_trials ?? ''} डाली गई त्रुटियों में से पकड़ी गईं`)], [bench ? `${(bench.located_rate * 100).toFixed(1)}%` : '…', t('traced to the exact place', 'सटीक स्थान तक पहुँचीं')], ['0', t('real DPRs measured so far. These figures are from demonstration DPRs.', 'वास्तविक डीपीआर अब तक मापे गए। ये आँकड़े प्रदर्शन डीपीआर के हैं।')]] as const).map(([v, l], i) => (
                <motion.div key={i} {...rise} className="border-t border-white/25 pt-5"><div className="font-mono text-[52px] leading-none tracking-[-0.05em]">{v}</div><p className="mt-4 max-w-[26ch] text-[15px] leading-relaxed text-[#cfcfc8]">{l}</p></motion.div>
              ))}
            </div>
            <div className="mt-16 grid gap-10 md:grid-cols-3">
              {([[t('The officer decides', 'निर्णय अधिकारी का'), t('Every finding waits for an officer to accept, change or reject it, and each decision is logged.', 'हर निष्कर्ष अधिकारी की स्वीकृति, बदलाव या अस्वीकृति की प्रतीक्षा करता है, और हर निर्णय दर्ज होता है।')], [t('DPRs stay on your machine', 'डीपीआर आपकी मशीन पर'), t('Language models run locally. Only map and terrain tiles come from the internet.', 'भाषा मॉडल स्थानीय रूप से चलते हैं। केवल मानचित्र इंटरनेट से आते हैं।')], [t('Rules, not guesses', 'अनुमान नहीं, नियम'), t('Fixed rules find the problems. The language model only helps word them.', 'समस्याएँ निश्चित नियम खोजते हैं। भाषा मॉडल केवल लिखने में मदद करता है।')]] as const).map(([h, p]) => (
                <div key={h}><h3 className="text-[19px] font-semibold tracking-[-0.01em]">{h}</h3><p className="mt-2 max-w-[38ch] text-[15px] leading-relaxed text-[#cfcfc8]">{p}</p></div>
              ))}
            </div>
          </div>
        </section>

        <BuiltFor t={t} />
        <section className={`${WRAP} flex flex-col items-start gap-8 border-t border-rule-2 py-20 sm:py-28`}>
          <motion.h2 {...rise} className={H2}>{t('Start with a DPR. End with a road you can trust.', 'डीपीआर से शुरू करें। भरोसेमंद सड़क पर पहुँचें।')}</motion.h2>
          <div className="flex flex-wrap gap-3"><Link to="/review" className="flex h-12 items-center gap-2.5 rounded-sm bg-saf px-6 text-[15.5px] font-semibold text-night no-underline hover:bg-saf-2">{t('Review a DPR', 'डीपीआर की समीक्षा करें')} <ArrowRight size={17} /></Link>
            <Link to="/twins" className="flex h-12 items-center rounded-sm border border-ink px-6 text-[15.5px] font-semibold text-ink no-underline hover:bg-sheet">{t('Explore the twins', 'डिजिटल ट्विन देखें')}</Link>
            <Link to="/app" onClick={() => useUi.getState().setTour(0)} className="flex h-12 items-center rounded-sm border border-ink px-6 text-[15.5px] font-semibold text-ink no-underline hover:bg-sheet">{t('Take the tour', 'परिचय देखें')}</Link></div>
        </section>
        <section className={`${WRAP} border-t border-rule-2 py-16 sm:py-20`}>
          <motion.h2 {...rise} className={H2}>{t('Read the reports. Watch it work.', 'रिपोर्ट पढ़ें। काम करते देखें।')}</motion.h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MEDIA.map(m => (
              <div key={m.key} className="flex flex-col gap-3 rounded-sm border border-rule-2 bg-sheet p-5">
                <div className="flex items-center gap-2 text-[16px] font-semibold text-ink">{m.kind === 'video' ? <PlayCircle size={18} className="text-reg" /> : <FileText size={18} className="text-reg" />}{t(m.title, m.hi)}</div>
                <p className="m-0 flex-1 text-[13.5px] leading-relaxed text-ink-3">{m.about}</p>
                <div className="flex flex-wrap gap-2">
                  <a href={m.href} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-1.5 rounded-sm bg-ink px-3.5 text-[13.5px] font-semibold text-paper no-underline hover:bg-ink-2">{m.kind === 'video' ? t('Watch on Drive', 'ड्राइव पर देखें') : t('Open on Drive', 'ड्राइव पर खोलें')}<ArrowUpRight size={14} /></a>
                  {'pdf' in m && <a href={m.pdf} target="_blank" rel="noreferrer" className="flex h-9 items-center rounded-sm border border-ink px-3.5 text-[13.5px] font-semibold text-ink no-underline hover:bg-sheet-2">PDF</a>}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href={LIVE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-reg">{t('Live demo (synthetic DPRs)', 'लाइव डेमो (सिंथेटिक डीपीआर)')}<ArrowUpRight size={14} /></a>
            <a href={DRIVE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-reg">{t('All files on Google Drive', 'सभी फ़ाइलें गूगल ड्राइव पर')}<ArrowUpRight size={14} /></a>
          </div>
          <p className="mt-2 text-[12.5px] text-ink-3">{t('The live demo runs on a free server: it sleeps when idle and takes about a minute to wake.', 'लाइव डेमो मुफ़्त सर्वर पर है: निष्क्रिय होने पर सो जाता है, जागने में लगभग एक मिनट लगता है।')}</p>
        </section>
        <footer className={`${WRAP} flex flex-wrap justify-between gap-3 border-t border-rule-2 py-6 text-[12.5px] text-ink-3`}><span>PRAMAAN · NHAI Innovation Hackathon 8.0 · Made by Team Outliers: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani, Shreyas Kale</span><span>Imagery © Esri World Imagery · Elevation: AWS Terrain Tiles · Roads © OpenStreetMap contributors</span></footer>
      </main>
    </div>
  )
}

/* ------------------------------------------------ hero: the real twin, one shot per screen of scroll */

/** the 3-D hero needs real graphics hardware; software renderers (and save-data) get the plain background */
function gpuOk(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number }
  if (nav.connection?.saveData || (nav.deviceMemory !== undefined && nav.deviceMemory < 4)) return false
  try {
    const gl = document.createElement('canvas').getContext('webgl2') as WebGL2RenderingContext | null
    if (!gl) return false
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|software|basic render/i.test(name)
  } catch { return false }
}

/** mount the 3-D once the page has loaded and gone idle, so the text and buttons are usable first */
function useLate3d(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let done = false
    const go = () => { if (!done) { done = true; setOk(gpuOk()) } }
    const idle = () => ('requestIdleCallback' in window ? window.requestIdleCallback(go, { timeout: 2500 }) : setTimeout(go, 1200))
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true })
    return () => { done = true; window.removeEventListener('load', idle) }
  }, [])
  return ok
}

function Hero({ t, scroller }: { t: T; scroller: React.RefObject<HTMLDivElement | null> }) {
  const still = useReducedMotion()
  const three = useLate3d()
  const box = useRef<HTMLElement>(null)
  const [i, setI] = useState(0)
  const [out, setOut] = useState(false)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const h = () => {
      const H = el.clientHeight
      setI(Math.max(0, Math.min(SHOTS.length - 1, Math.round(el.scrollTop / H))))
      setOut(el.scrollTop > (box.current?.offsetHeight ?? 0))
    }
    h(); el.addEventListener('scroll', h, { passive: true }); return () => el.removeEventListener('scroll', h)
  }, [scroller])
  const s = SHOTS[still ? 0 : i]
  const story = useMemo(() => ({ range: RANGE, cam: s.cam, overlays: OVERLAYS, show: s.show }), [s])
  const text = [
    [t('Every page read.\nEvery finding proven.', 'हर पृष्ठ पढ़ा।\nहर निष्कर्ष प्रमाणित।'), t('PRAMAAN checks a highway DPR against its codes, drawings and schedules, then shows each problem on the road it affects.', 'PRAMAAN राजमार्ग डीपीआर को कोड, ड्रॉइंग और अनुसूचियों से मिलाता है, और हर समस्या सड़क पर दिखाता है।')],
    [t('Somewhere in a DPR,\none number is wrong.', 'डीपीआर में कहीं,\nएक संख्या गलत है।'), t('Officers check by sampling. This underpass is one of 29 vehicular underpasses in a single schedule.', 'अधिकारी नमूने से जाँचते हैं। यह अंडरपास एक अनुसूची में दर्ज अनेक संरचनाओं में से एक है।')],
    [t('Half a metre\ntoo low.', 'आधा मीटर\nनीचा।'), t('The schedule allows 5.0 m of headroom. The code asks for 5.5 m. Built this way, tall trucks would have too little room.', 'अनुसूची में 5.0 मीटर ऊँचाई है। कोड 5.5 मीटर माँगता है। ऐसे बना तो ऊँचे ट्रकों के लिए जगह कम होगी।')],
    [t('Fixed on paper,\nnot in concrete.', 'काग़ज़ पर सुधार,\nकंक्रीट में नहीं।'), t('PRAMAAN finds it before anyone pours a foundation, and shows the officer the page it came from.', 'PRAMAAN नींव डलने से पहले इसे खोजता है, और अधिकारी को वही पृष्ठ दिखाता है।')],
  ]
  return (
    <section ref={box} className="relative" style={{ height: `${SHOTS.length * 100}vh` }}>
      <div className="sticky top-0 h-screen overflow-hidden bg-night-2">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {three && <Suspense fallback={null}><TwinView cid={CID} story={story} hero paused={out} light={s.light} /></Suspense>}
        </div>
        {three === false && <p className="absolute right-4 top-4 text-[12px] text-[#c9c6bd] sm:right-6">{t('The 3-D road needs a graphics card; open the app for the full view.', '3-D सड़क के लिए ग्राफ़िक्स कार्ड चाहिए; पूरा दृश्य ऐप में देखें।')}</p>}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(20,24,27,.82),rgba(20,24,27,.35)_38%,rgba(20,24,27,.05)_70%)]" />
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-end p-5 pb-16 sm:p-10 sm:pb-16">
          <motion.div key={i} initial={still ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }} className="max-w-[760px] text-[#f6f4ef]">
            {i === 0
              ? <h1 className="whitespace-pre-line text-[clamp(38px,6vw,76px)] font-semibold leading-[1.02] tracking-[-0.035em]">{text[0][0]}</h1>
              : <h2 className="whitespace-pre-line text-[clamp(38px,6vw,76px)] font-semibold leading-[1.02] tracking-[-0.035em]">{text[i][0]}</h2>}
            <p className="mt-5 max-w-[54ch] text-[clamp(15.5px,1.4vw,19px)] leading-relaxed">{text[i][1]}</p>
          </motion.div>
          <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-4">
            <Link to="/app" className="flex h-12 items-center gap-2.5 rounded-sm bg-saf px-6 text-[15.5px] font-semibold text-night no-underline hover:bg-saf-2">{t('Open the appraisal', 'मूल्यांकन खोलें')} <ArrowRight size={17} /></Link>
            <button onClick={() => usePitch.getState().open()} className="flex h-12 items-center gap-2.5 rounded-sm border border-[#e4e2da]/70 bg-night/40 px-5 text-[15px] font-medium text-[#f6f4ef] hover:border-saf hover:text-saf"><Presentation size={17} />{t('Watch the pitch', 'प्रस्तुति देखें')}</button>
            <span className="text-[14px] text-[#e4e2da]">{i < SHOTS.length - 1 ? t('or scroll to follow one finding', 'या एक निष्कर्ष देखने के लिए स्क्रॉल करें') : t('Keep scrolling', 'स्क्रॉल करते रहें')}</span>
          </div>
        </div>
        <div className="pointer-events-auto absolute right-4 top-1/2 flex -translate-y-1/2 flex-col gap-1.5 sm:right-6">
          {SHOTS.map((_, k) => <button key={k} aria-label={`${k + 1} / ${SHOTS.length}`} aria-current={k === i} onClick={() => scroller.current?.scrollTo({ top: k * scroller.current.clientHeight, behavior: still ? 'auto' : 'smooth' })} className="grid h-9 w-6 place-items-center"><span className={`w-[3px] transition-all ${k === i ? 'h-9 bg-saf' : 'h-5 bg-white/60'}`} /></button>)}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------ one finding, on its real page */

function Finding({ t, o }: { t: T; o?: Observation }) {
  // the evidence service needs to know whose DPR the page belongs to
  const src = useMemo(() => {
    if (!o) return null
    const now = useStore.getState().corridorId
    setDprCid(CID); const u = pageUrl(o.evidence[0], { crop: true, zoom: 2 }); setDprCid(now)
    return u
  }, [o])
  return (
    <section className={`${WRAP} pb-24 sm:pb-32`}>
      <motion.h2 {...rise} className={H2}>{t('The proof is one click away.', 'प्रमाण बस एक क्लिक दूर।')}</motion.h2>
      <p className="mt-5 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">{t('The same underpass, as the reviewing officer sees it: the row on the page, the clause it breaks, and what to do.', 'वही अंडरपास, जैसा अधिकारी देखता है: पृष्ठ की पंक्ति, टूटा हुआ नियम, और समाधान।')}</p>
      <motion.div {...rise} className="mt-10 grid border border-rule-2 bg-sheet lg:grid-cols-[1.55fr_1fr]">
        <div className="relative min-h-[260px] overflow-hidden border-b border-rule-2 bg-rule lg:border-b-0 lg:border-r">
          {src ? <img src={src} alt={t('The Schedule B row for the underpass, highlighted on its page', 'अनुसूची बी की चिन्हित पंक्ति')} className="h-full w-full bg-white object-contain" loading="lazy" /> : <div className="skeleton absolute inset-0" />}
          <motion.span aria-hidden className="absolute inset-x-0 h-[2px] bg-saf" initial={{ top: '0%', opacity: 0 }} whileInView={{ top: '100%', opacity: [0, 1, 1, 0] }} viewport={{ once: true }} transition={{ duration: 2.2, ease: 'easeInOut', delay: 0.3 }} />
        </div>
        <div className="flex flex-col p-6 sm:p-8">
          {o ? <>
            <div className="flex items-center gap-2 text-[14px] font-semibold text-crit"><SevGlyph s={o.severity} size={13} /> {t(o.severity, 'गंभीर')}</div>
            <h3 className="mt-2 text-[23px] font-semibold leading-tight tracking-[-0.02em]">{o.title}</h3>
            <div className="mt-6 grid grid-cols-2 border-y border-rule-2">
              <div className="py-4"><div className="text-[13px] text-ink-3">{t('Found', 'पाया गया')}</div><div className="mt-1 font-mono text-[30px] tracking-[-0.04em] text-crit">5.0 m</div></div>
              <div className="border-l border-rule-2 py-4 pl-5"><div className="text-[13px] text-ink-3">{t('Required', 'आवश्यक')}</div><div className="mt-1 font-mono text-[30px] tracking-[-0.04em] text-ok">5.5 m</div></div>
            </div>
            <p className="mt-4 text-[14.5px] text-ink-2">{o.requirement.code}, {o.requirement.clause}</p>
            <p className="mt-1 text-[14.5px] text-ink-2">{o.action}</p>
            <motion.div initial={{ opacity: 0, scale: 1.6, rotate: -10 }} whileInView={{ opacity: 1, scale: 1, rotate: -3 }} viewport={{ once: true }} transition={{ delay: 1.6, type: 'spring', stiffness: 320, damping: 18 }} className="mt-auto self-start border-2 border-stamp px-3 py-1.5 text-[14px] font-bold text-stamp">{t('Pending officer review', 'अधिकारी की समीक्षा लंबित')}</motion.div>
          </> : <div className="skeleton h-64" />}
        </div>
      </motion.div>
    </section>
  )
}

/* ------------------------------------------------ the five checks */

function Checks({ t, review }: { t: T; review: ReviewData | null }) {
  const area = (a: string) => review?.summary.by_area?.[a as keyof typeof review.summary.by_area] ?? 0
  const rows = [
    ['/review/extract', t('Read', 'पढ़ना'), t('Every report, schedule, drawing and estimate is read, and each value keeps its page.', 'हर रिपोर्ट, अनुसूची, ड्रॉइंग और अनुमान पढ़ा जाता है; हर मान अपना पृष्ठ रखता है।'), `${int(review?.summary.entities ?? 0)} ${t('values', 'मान')}`],
    ['/review/technical', t('Engineering', 'अभियांत्रिकी'), t('Curves, gradients, clearances and pavement against IRC and MoRTH.', 'मोड़, ढाल, ऊँचाई और पेवमेंट: आईआरसी और मंत्रालय के मानकों पर।'), `${area('technical')} ${t('findings', 'निष्कर्ष')}`],
    ['/review/schedules', t('Schedules and drawings', 'अनुसूचियाँ और ड्रॉइंग'), t('What the contract says against what the drawing shows.', 'अनुबंध क्या कहता है, ड्रॉइंग क्या दिखाती है।'), `${area('schedule')} ${t('findings', 'निष्कर्ष')}`],
    ['/review/completeness', t('Completeness', 'पूर्णता'), t('Anything one document lists and another leaves out.', 'जो एक दस्तावेज़ में है और दूसरे में नहीं।'), `${area('completeness')} ${t('findings', 'निष्कर्ष')}`],
    ['/review/cost', t('Cost', 'लागत'), t('Arithmetic, duplicate items and quantities, worked out again.', 'गणना, दोहराव और मात्राएँ, दोबारा जाँची गईं।'), `${area('cost')} ${t('findings', 'निष्कर्ष')}`],
  ]
  return (
    <section className={`${WRAP} pb-24 sm:pb-32`}>
      <motion.h2 {...rise} className={H2}>{t('Five checks on every DPR.', 'हर डीपीआर पर पाँच जाँचें।')}</motion.h2>
      <div className="mt-10 border-b border-rule-2">
        {rows.map(([to, h, p, n]) => (
          <Link key={to} to={to} className="group grid items-baseline gap-x-8 gap-y-1 border-t border-rule-2 py-6 text-ink no-underline transition-colors hover:bg-sheet sm:grid-cols-[minmax(220px,1fr)_2fr_auto] sm:px-3">
            <span className="text-[23px] font-semibold tracking-[-0.02em]">{h}</span><span className="text-[16px] leading-relaxed text-ink-2">{p}</span>
            <span className="flex items-center gap-3 whitespace-nowrap font-mono text-[14px] text-ink-3">{review ? n : '…'} <ArrowRight size={17} className="text-saf transition-transform group-hover:translate-x-1" /></span>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-ink-3">{t('Counts are from the NH-275 demonstration DPR.', 'संख्याएँ NH-275 प्रदर्शन डीपीआर से हैं।')}</p>
    </section>
  )
}

const HI: Record<string, [string, string]> = { bridge: ['पुल ट्विन', 'क्या ड्रॉइंग अनुसूची से मेल खाती है?'], pavement: ['पेवमेंट ट्विन', 'यह सड़क कितने साल चलेगी?'], flood: ['बाढ़ ट्विन', 'पानी सड़क तक कहाँ पहुँचेगा?'], safety: ['सुरक्षा ट्विन', 'कौन से मोड़ बहुत तेज़ हैं?'], time: ['4D निर्माण ट्विन', 'क्या बनेगा, और कब?'] }
const ART: Record<string, React.ReactNode> = {
  bridge: <><path d="M10 52H190M10 60H190M50 60V96M100 60V96M150 60V96M0 96H200" /><circle cx="100" cy="56" r="13" className="text-saf" stroke="currentColor" strokeWidth="2.5" /></>,
  pavement: <><path d="M20 40 110 22 180 42 90 62ZM20 40V50L90 72V62M90 72 180 52V42M20 60 90 84 180 62M20 70 90 96 180 72M20 80 90 108 180 82M20 50V80M180 52V82M90 72V108" /><path d="M20 60 90 84 180 62" className="text-saf" stroke="currentColor" strokeWidth="3" /></>,
  flood: <><path d="M0 92C40 92 55 48 95 50S150 84 200 34" /><path d="M0 74C14 68 26 80 40 74S66 70 72 74M0 84C14 78 26 90 40 84S56 82 62 84" stroke="#1f5f94" strokeWidth="2.5" /><path d="M0 42H200M0 47H200" className="text-saf" stroke="currentColor" /></>,
  safety: <><path d="M10 110C40 40 80 100 110 55S160 30 195 22M22 114C52 50 90 112 122 64S168 42 198 34" /><path d="M76 84C92 82 102 68 110 55M88 98C104 94 113 78 122 64" className="text-saf" stroke="currentColor" strokeWidth="3.5" /></>,
  time: <><path d="M5 108H195" />{[24, 40, 34, 62, 78, 58, 70, 44, 26, 12].map((h, i) => <rect key={i} x={10 + i * 18.5} y={108 - h} width="12" height={h} className={i === 4 ? 'text-saf' : ''} fill={i === 4 ? 'currentColor' : 'none'} />)}</>,
}

function Twins({ t }: { t: T }) {
  return (
    <section className="border-y border-rule-2 bg-sheet py-24 sm:py-32">
      <div className={WRAP}>
        <motion.h2 {...rise} className={H2}>{t('Five digital twins. One question each.', 'पाँच डिजिटल ट्विन। हर एक का एक सवाल।')}</motion.h2>
        <div className="mt-12 grid gap-px bg-rule-2 sm:grid-cols-2 lg:grid-cols-6">
          {TWINS.map((k, i) => (
            <Link key={k.key} to={`/twins/${k.key}`} className={`group flex flex-col bg-sheet p-6 text-ink no-underline transition-colors hover:bg-paper ${i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'} ${i === 4 ? 'sm:col-span-2 lg:col-span-2' : ''}`}>
              <svg viewBox="0 0 200 120" className="h-[120px] w-[200px] max-w-full" fill="none" stroke="#1b2125" strokeWidth="1.5" aria-hidden>{ART[k.key]}</svg>
              <span className="mt-5 text-[22px] font-semibold leading-snug tracking-[-0.02em]">{t(k.ask, HI[k.key][1])}</span>
              <span className="mt-1.5 flex items-center gap-2 text-[15px] text-ink-3">{t(k.name, HI[k.key][0])} <ArrowRight size={15} className="text-saf transition-transform group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------ the corridors, at their true positions */

function Network({ t, dprs }: { t: T; dprs: DprRow[] | null }) {
  const [lines, setLines] = useState<{ cid: string; name: string; d: string; x: number; y: number }[]>([])
  const [hot, setHot] = useState<string | null>(null)
  const set = useStore(s => s.setCorridor)
  useEffect(() => {
    if (!dprs) return
    let dead = false
    Promise.all(dprs.filter(d => d.synthetic).map(d => fetch(`/api/twin/${d.cid}/geometry?step=1500`).then(r => r.json()).then(g => ({ d, p: g.points as number[][] })))).then(all => {
      if (dead) return
      const P = all.flatMap(a => a.p), lon = P.map(p => p[1]), lat = P.map(p => p[2])
      const x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = Math.min(...lat), y1 = Math.max(...lat)
      const k = 560 / (y1 - y0), kx = k * Math.cos(((y0 + y1) / 2) * Math.PI / 180), ox = (520 - (x1 - x0) * kx) / 2
      setLines(all.map(a => { const q = a.p.map(p => [ox + (p[1] - x0) * kx, 20 + (y1 - p[2]) * k]); const m = q[q.length >> 1]; return { cid: a.d.cid, name: a.d.name, d: 'M' + q.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L'), x: m[0], y: m[1] } }))
    }).catch(() => {})
    return () => { dead = true }
  }, [dprs])
  return (
    <section className={`${WRAP} grid items-center gap-10 py-24 sm:py-32 lg:grid-cols-2`}>
      <div>
        <motion.h2 {...rise} className={H2}>{t('Nine corridors, ready to open.', 'नौ कॉरिडोर, खुलने को तैयार।')}</motion.h2>
        <div className="mt-8 border-b border-rule-2">
          {dprs?.filter(d => d.synthetic).map(d => (
            <Link key={d.cid} to="/app" onClick={() => set(d.cid)} onMouseEnter={() => setHot(d.cid)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(d.cid)} className={`flex items-center justify-between gap-4 border-t border-rule-2 py-3 text-[15.5px] text-ink no-underline ${hot === d.cid ? 'bg-sheet' : ''}`}><span className="font-medium">{d.name}</span><span className="whitespace-nowrap font-mono text-[13px] text-ink-3">{d.findings} {t('findings', 'निष्कर्ष')}</span></Link>
          ))}
        </div>
      </div>
      <svg viewBox="0 0 520 600" className="mx-auto max-h-[620px] w-full" role="img" aria-label={t('The nine corridors at their true positions', 'नौ कॉरिडोर अपने वास्तविक स्थान पर')}>
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M0 ${i * 75}H520M${i * 65} 0V600`} stroke="var(--color-rule)" />)}
        {lines.map((l, i) => { const on = hot === l.cid; return (
          <g key={l.cid} onMouseEnter={() => setHot(l.cid)} onMouseLeave={() => setHot(null)}>
            <circle cx={l.x} cy={l.y} r="18" fill={on ? '#e2641a' : 'transparent'} opacity=".18" />
            <motion.path d={l.d} fill="none" stroke={on ? '#e2641a' : '#1b2125'} strokeWidth={on ? 5 : 3.2} strokeLinecap="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.6 }} />
            <text x={l.x + (i % 2 ? -16 : 16)} y={l.y + 4} textAnchor={i % 2 ? 'end' : 'start'} fontSize="12.5" fontWeight={on ? 700 : 500} fill="#1b2125">{l.name.split(' ')[0]}</text>
          </g>) })}
      </svg>
    </section>
  )
}
