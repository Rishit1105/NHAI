import { useMemo, useRef, useState } from 'react'
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { Database, FileStack, HardDrive, Languages, Lock, Network, ScrollText } from 'lucide-react'
import { pageUrl, setDprCid, type DprRow, type Evidence, type ReviewData } from '@/lib/api'
import { useStore } from '@/lib/store'
import { int } from '@/lib/fmt'

type T = (en: string, hi: string) => string
const WRAP = 'mx-auto w-full max-w-[1320px] px-5 sm:px-10'
const H2 = 'max-w-[15em] text-balance text-[clamp(30px,4.2vw,52px)] font-semibold leading-[1.06] tracking-[-0.03em]'
const rise = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as const } }

/** a page image of a demonstration DPR (the evidence service is told whose DPR it is, then put back) */
function page(cid: string, e: Evidence, opts: Parameters<typeof pageUrl>[1]) {
  const now = useStore.getState().corridorId
  setDprCid(cid); const u = pageUrl(e, opts); setDprCid(now)
  return u
}
const short = (f: string) => f.replace(/\s*\(NH[^)]*\)|\s*SYNTHETIC|\.pdf$/gi, '').trim()

/* ------------------------------------------------ the problem: a pile of pages, read by sampling */

export function Problem({ t, dprs, review, cid, scroller }: { t: T; dprs: DprRow[] | null; review: ReviewData | null; cid: string; scroller: React.RefObject<HTMLDivElement | null> }) {
  const still = useReducedMotion()
  const box = useRef<HTMLElement>(null)
  const { scrollYProgress: p } = useScroll({ container: scroller, target: box, offset: ['start end', 'end start'] })
  const pages = useMemo(() => {
    const seen = new Set<string>(), out: { src: string; name: string; bad: boolean }[] = []
    for (const o of review?.observations ?? []) {
      const e = o.evidence.find(x => x.page && x.file.endsWith('.pdf'))
      if (!e || seen.has(e.file)) continue
      seen.add(e.file)
      out.push({ src: page(cid, { ...e, boxes: undefined }, { zoom: 0.45, plain: true }), name: short(e.file), bad: o.rule_id === 'TEC-07' })
      if (out.length === 7) break
    }
    return out
  }, [review, cid])
  const n = dprs?.filter(d => d.synthetic) ?? []
  const avg = (f: (d: DprRow) => number) => (n.length ? Math.round(n.reduce((a, d) => a + f(d), 0) / n.length) : null)
  const spread = useTransform(p, [0.15, 0.55], [0, 1])
  const [s, setS] = useState(still ? 1 : 0)
  useMotionValueEvent(spread, 'change', v => { if (!still) setS(v) })
  return (
    <section ref={box} className="border-b border-rule-2 bg-sheet py-24 sm:py-32">
      <div className={`${WRAP} grid items-center gap-14 lg:grid-cols-[1fr_1.1fr]`}>
        <div>
          <motion.h2 {...rise} className={H2}>{t('A DPR is a pile of pages. Officers can only sample it.', 'डीपीआर पन्नों का ढेर है। अधिकारी केवल नमूना जाँच पाते हैं।')}</motion.h2>
          <p className="mt-6 max-w-[52ch] text-[17px] leading-relaxed text-ink-2">{t('Reports, schedules, drawings and estimates arrive together, and the same number appears in several of them. A reviewer has weeks, not months, so most of it is checked by sampling. A wrong number that slips through is found on site, when changing it means a change of scope.',
            'रिपोर्ट, अनुसूचियाँ, ड्रॉइंग और अनुमान साथ आते हैं, और एक ही संख्या कई जगह होती है। समीक्षक के पास महीने नहीं, हफ़्ते होते हैं, इसलिए ज़्यादातर नमूने से जाँचा जाता है। छूटी हुई गलत संख्या स्थल पर मिलती है, जब उसे बदलना कार्य-क्षेत्र में बदलाव बन जाता है।')}</p>
          <dl className="mt-10 grid grid-cols-3 border-t border-rule-2">
            {([[avg(d => d.documents), t('documents in one package', 'एक पैकेज में दस्तावेज़')], [avg(d => d.pages), t('pages', 'पृष्ठ')], [avg(d => d.checks), t('checks PRAMAAN runs on them', 'जाँचें जो PRAMAAN करता है')]] as const).map(([v, l], i) => (
              <div key={i} className={`pt-5 ${i ? 'border-l border-rule-2 pl-5' : 'pr-5'}`}><dd className="font-mono text-[clamp(28px,3.4vw,44px)] leading-none tracking-[-0.05em]">{v === null ? '…' : int(v)}</dd><dt className="mt-2 text-[14px] leading-snug text-ink-2">{l}</dt></div>))}
          </dl>
          <p className="mt-3 text-[12.5px] text-ink-3">{t('Averages of the nine demonstration DPRs, which are shorter than real ones.', 'नौ प्रदर्शन डीपीआर का औसत; ये वास्तविक डीपीआर से छोटे हैं।')}</p>
        </div>
        <div className="relative mx-auto h-[440px] w-full max-w-[560px]" aria-hidden>
          {pages.map((g, i) => {
            const k = i - (pages.length - 1) / 2
            return (
              <div key={g.src} className={`absolute left-1/2 top-1/2 w-[46%] border bg-white shadow-[0_10px_30px_rgba(27,33,37,.16)] ${g.bad && s > 0.6 ? 'border-crit' : 'border-rule-2'}`}
                style={{ transform: `translate(-50%,-50%) translate(${k * 52 * s}px, ${(Math.abs(k) * 14 - 10) * s - i * 3 * (1 - s)}px) rotate(${k * 5 * s + (i % 2 ? 1.2 : -1.2) * (1 - s)}deg)`, zIndex: g.bad ? 20 : 10 - Math.abs(Math.round(k)) }}>
                <img src={g.src} alt="" className="block w-full" loading="lazy" />
                <span className="absolute inset-x-0 bottom-0 bg-ink/80 px-2 py-1 text-[11px] text-white">{g.name}</span>
                {g.bad && <span className="absolute -right-2 -top-3 bg-crit px-2 py-1 text-[11px] font-semibold text-white" style={{ opacity: s > 0.6 ? 1 : 0, transition: 'opacity .3s' }}>{t('5.0 m where 5.5 m is needed', '5.5 मी. की जगह 5.0 मी.')}</span>}
              </div>)
          })}
          {!pages.length && <div className="skeleton absolute inset-10" />}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------ the scan: a line passes, values come off the page with their source */

export function Scan({ t, review, cid, scroller }: { t: T; review: ReviewData | null; cid: string; scroller: React.RefObject<HTMLDivElement | null> }) {
  const still = useReducedMotion()
  const box = useRef<HTMLElement>(null)
  const { scrollYProgress: p } = useScroll({ container: scroller, target: box, offset: ['start start', 'end end'] })
  const [v, setV] = useState(still ? 1 : 0)
  useMotionValueEvent(p, 'change', x => { if (!still) setV(x) })
  const rows = useMemo(() => {
    const out: { label: string; value: string; doc: string; page: number; src: string }[] = [], files = new Set<string>()
    for (const o of review?.observations ?? []) {
      const e = o.evidence.find(x => x.page && x.boxes?.length && x.file.endsWith('.pdf'))
      const x = o.extracted
      if (!e || files.has(e.file) || x === null || x === undefined || typeof x === 'object') continue
      files.add(e.file)
      const value = typeof x === 'number' ? (x > 1e6 ? `₹${int(x)}` : int(x) === String(x) ? String(x) : x.toLocaleString('en-IN')) : String(x)
      out.push({ label: o.rule_title.replace(/\s*\(.*\)$/, ''), value, doc: short(e.file), page: e.page!, src: page(cid, e, { zoom: 0.9, crop: false }) })
      if (out.length === 5) break
    }
    return out
  }, [review, cid])
  const at = Math.min(rows.length - 1, Math.floor(v * rows.length))
  const cur = rows[Math.max(0, at)]
  const local = rows.length ? (v * rows.length) % 1 : 0
  return (
    <section ref={box} className="relative bg-night text-paper" style={{ height: still ? 'auto' : `${Math.max(rows.length, 1) * 70 + 60}vh` }}>
      <div className={`${still ? '' : 'sticky top-0 h-screen'} flex items-center overflow-hidden py-16`}>
        <div className={`${WRAP} grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]`}>
          <div>
            <h2 className={H2}>{t('Every value is read with the page it came from.', 'हर मान उसी पृष्ठ के साथ पढ़ा जाता है जहाँ से आया।')}</h2>
            <p className="mt-5 max-w-[50ch] text-[16.5px] leading-relaxed text-[#cfcfc8]">{t('Text, tables and drawing title blocks are read line by line. Each number keeps its document, page and position, so any finding can be traced back in one click.', 'पाठ, तालिकाएँ और ड्रॉइंग के शीर्षक-खंड पंक्ति-दर-पंक्ति पढ़े जाते हैं। हर संख्या अपना दस्तावेज़, पृष्ठ और स्थान रखती है।')}</p>
            <table className="mt-8 w-full text-[14px]">
              <thead><tr className="border-b border-white/25 text-left text-[12px] uppercase tracking-[0.08em] text-[#9da3a6]"><th className="py-2 font-medium">{t('Value', 'मान')}</th><th className="py-2 font-medium">{t('What it is', 'क्या है')}</th><th className="py-2 text-right font-medium">{t('Source', 'स्रोत')}</th></tr></thead>
              <tbody>{rows.map((r, i) => {
                const on = still || i < at || (i === at && local > 0.55)
                return (
                  <tr key={r.doc} className="border-b border-white/10" style={{ opacity: on ? 1 : 0.18, transition: 'opacity .35s' }}>
                    <td className="py-2.5 pr-3 font-mono text-[15px] text-saf">{r.value}</td><td className="py-2.5 pr-3 text-[#e4e2da]">{r.label}</td><td className="whitespace-nowrap py-2.5 text-right text-[12.5px] text-[#9da3a6]">{r.doc}, p. {r.page}</td></tr>)
              })}</tbody>
            </table>
            <p className="mt-3 text-[12px] text-[#9da3a6]">{t('From the NH-275 demonstration DPR.', 'NH-275 प्रदर्शन डीपीआर से।')}</p>
          </div>
          <div className="relative mx-auto aspect-[1/1.3] w-full max-w-[520px] overflow-hidden border border-white/20 bg-white" aria-hidden>
            {cur ? <img key={cur.src} src={cur.src} alt="" className="h-full w-full object-contain" /> : <div className="skeleton absolute inset-0" />}
            {!still && <span className="absolute inset-x-0 h-[3px] bg-reg shadow-[0_0_18px_4px_rgba(31,95,148,.55)]" style={{ top: `${local * 100}%` }} />}
            {cur && <span className="absolute left-3 top-3 bg-night/85 px-2 py-1 font-mono text-[11.5px] text-white">{cur.doc} · p. {cur.page}</span>}
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------ built for NHAI: where it runs and what it connects to */

export function BuiltFor({ t }: { t: T }) {
  const facts: [React.ElementType, string, string][] = [
    [HardDrive, t('Runs on NHAI machines', 'एनएचएआई की मशीनों पर'), t('One docker compose command, or two terminals. No cloud account.', 'एक docker compose कमांड, या दो टर्मिनल। कोई क्लाउड खाता नहीं।')],
    [Lock, t('Works offline', 'ऑफ़लाइन चलता है'), t('With PRAMAAN_OFFLINE=1 every outside connection is blocked except map tiles. The badge checks it live.', 'PRAMAAN_OFFLINE=1 से नक्शों को छोड़ हर बाहरी कनेक्शन बंद। बैज इसे लाइव जाँचता है।')],
    [Languages, t('English and Hindi', 'अंग्रेज़ी और हिन्दी'), t('Sahayak answers in either. The landing page switches with one button.', 'सहायक दोनों में उत्तर देता है। यह पृष्ठ एक बटन से बदलता है।')],
    [ScrollText, t('A record that shows tampering', 'छेड़छाड़ दिखाने वाला रिकॉर्ड'), t('Every officer decision is hash-chained. Editing or deleting one breaks the chain.', 'हर निर्णय हैश-श्रृंखला में है। एक भी बदला तो श्रृंखला टूटती है।')],
  ]
  const out: [string, string, boolean][] = [
    ['eOffice', t('observation memo', 'टिप्पणी ज्ञापन'), false], ['PMIS / Datalake', t('findings and decisions', 'निष्कर्ष और निर्णय'), false],
    ['PM Gati Shakti', t('alignment and structures', 'संरेखण और संरचनाएँ'), false], ['Bhoomi Rashi', t('land needed', 'आवश्यक भूमि'), false],
  ]
  return (
    <section className={`${WRAP} py-24 sm:py-32`}>
      <motion.h2 {...rise} className={H2}>{t('Built to sit inside NHAI, not beside it.', 'एनएचएआई के भीतर बैठने के लिए बना, बाहर नहीं।')}</motion.h2>
      <div className="mt-12 grid items-stretch gap-6 lg:grid-cols-[1fr_auto_1.2fr_auto_1fr]">
        <div className="flex flex-col gap-2">
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-3">{t('In', 'आगत')}</div>
          {[[FileStack, t('DPR package: PDF, Excel, KML', 'डीपीआर पैकेज: PDF, Excel, KML')], [ScrollText, t('IRC and MoRTH clauses', 'आईआरसी और मंत्रालय के खंड')], [Network, t('Map and terrain tiles (public)', 'नक्शा और भू-भाग (सार्वजनिक)')]].map(([I, l]) => {
            const Icon = I as React.ElementType
            return <div key={l as string} className="flex items-center gap-3 border border-rule-2 bg-sheet px-4 py-3 text-[14.5px]"><Icon size={17} className="shrink-0 text-ink-3" />{l as string}</div>
          })}
        </div>
        <Arrow />
        <div className="flex flex-col justify-center border-2 border-ink bg-paper p-6">
          <div className="text-[24px] font-semibold tracking-[-0.02em]">PRAMAAN</div>
          <ul className="mt-3 space-y-1.5 text-[14px] text-ink-2">
            <li>{t('Rule engine and evidence', 'नियम इंजन और प्रमाण')}</li><li>{t('Local language models (Ollama)', 'स्थानीय भाषा मॉडल (Ollama)')}</li><li>{t('Digital twins', 'डिजिटल ट्विन')}</li><li>{t('SQL warehouse of every review', 'हर समीक्षा का SQL भंडार')}</li>
          </ul>
          <div className="mt-4 flex items-center gap-2 border-t border-rule-2 pt-3 font-mono text-[12.5px] text-ink"><Database size={14} />pramaan.observation.v1</div>
        </div>
        <Arrow />
        <div className="flex flex-col gap-2">
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-3">{t('Out', 'निर्गत')}</div>
          {out.map(([n, what]) => <div key={n} className="flex items-baseline justify-between gap-3 border border-dashed border-rule-2 px-4 py-3 text-[14.5px]"><span><b className="font-semibold">{n}</b> <span className="text-ink-3">· {what}</span></span><span className="shrink-0 text-[11.5px] text-ink-3">{t('planned', 'नियोजित')}</span></div>)}
        </div>
      </div>
      <p className="mt-4 max-w-[70ch] text-[13px] text-ink-3">{t('The JSON export in pramaan.observation.v1 works today, with a published schema. The four system adapters (dashed) are not built yet: they need each system\'s interface from NHAI.', 'pramaan.observation.v1 में JSON निर्यात आज काम करता है। चार सिस्टम एडेप्टर (डैश वाले) अभी नहीं बने: इनके लिए एनएचएआई से हर सिस्टम का इंटरफ़ेस चाहिए।')}</p>
      <div className="mt-14 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([I, h, p]) => <motion.div key={h} {...rise} className="border-t-2 border-ink pt-4"><I size={20} /><h3 className="mt-3 text-[18px] font-semibold tracking-[-0.01em]">{h}</h3><p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-2">{p}</p></motion.div>)}
      </div>
    </section>
  )
}

const Arrow = () => <div className="hidden items-center text-ink-3 lg:flex" aria-hidden><svg width="40" height="14" viewBox="0 0 40 14"><path d="M0 7H36M30 1l7 6-7 6" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></div>
