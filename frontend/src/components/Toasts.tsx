import { useEffect } from 'react'
import { create } from 'zustand'
import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'

type Tone = 'ok' | 'bad' | 'info'
interface Toast { id: number; at: number; text: string; tone: Tone; action?: { label: string; run: () => void; key?: string }; ms: number }
let seq = 0

export const useToasts = create<{ items: Toast[]; push: (t: Omit<Toast, 'id' | 'at' | 'ms' | 'tone'> & { tone?: Tone; ms?: number }) => number; drop: (id: number) => void }>(set => ({
  items: [],
  push: t => {
    const id = ++seq
    const item: Toast = { tone: 'ok', ms: t.action ? 8000 : 5000, ...t, id, at: Date.now() }
    set(s => ({ items: [...s.items.slice(-2), item] }))
    if (item.ms > 0) window.setTimeout(() => set(s => ({ items: s.items.filter(x => x.id !== id) })), item.ms)
    return id
  },
  drop: id => set(s => ({ items: s.items.filter(x => x.id !== id) })),
}))

/** say what happened, briefly, with one action when there is one (such as Undo) */
export const toast = (text: string, opts: { tone?: Tone; action?: Toast['action']; ms?: number } = {}) => useToasts.getState().push({ text, ...opts })

const ICON = { ok: CircleCheck, bad: CircleAlert, info: Info }
const TONE = { ok: 'text-[#56cfa8]', bad: 'text-[#ff8a7a]', info: 'text-[#83b4f2]' }

const FILE = /\.(csv|xlsx|pdf|json|zip|docx|kmz|geojson)(\?|$)|\/(export|download)/i

export function Toaster() {
  const { items, drop } = useToasts()
  // every download link in the app says that it started, unless its own click handler already did
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null
      if (!a || !a.href.includes('/api/') || !(a.hasAttribute('download') || FILE.test(a.pathname))) return
      window.setTimeout(() => {
        const recent = useToasts.getState().items.some(t => Date.now() - t.at < 400)    // the link's own handler spoke
        if (!recent) toast(`Downloading ${a.getAttribute('download') || decodeURIComponent(a.pathname.split('/').pop() || 'the file')}`, { tone: 'info', ms: 3500 })
      }, 0)
    }
    document.addEventListener('click', h)
    return () => document.removeEventListener('click', h)
  }, [])
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-16 left-1/2 z-[60] flex w-[min(92vw,520px)] -translate-x-1/2 flex-col items-center gap-2 print:hidden">
      <AnimatePresence initial={false}>{items.map(t => {
        const I = ICON[t.tone]
        return (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.2 }}
            role={t.tone === 'bad' ? 'alert' : 'status'} className="pointer-events-auto flex max-w-full items-center gap-3 rounded-sm bg-night px-4 py-2.5 text-[13px] text-white shadow-[0_8px_24px_rgba(0,0,0,.25)]">
            <I size={15} className={`shrink-0 ${TONE[t.tone]}`} aria-hidden />
            <span className="min-w-0">{t.text}</span>
            {t.action && <button className="shrink-0 font-semibold text-saf" onClick={() => { t.action!.run(); drop(t.id) }}>{t.action.label}{t.action.key && <kbd className="ml-1 font-mono text-[11px]">{t.action.key}</kbd>}</button>}
            <button aria-label="Dismiss" className="shrink-0 text-white/60 hover:text-white" onClick={() => drop(t.id)}><X size={14} /></button>
          </motion.div>)
      })}</AnimatePresence>
    </div>
  )
}
