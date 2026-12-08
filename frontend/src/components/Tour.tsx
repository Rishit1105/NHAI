import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { useUi } from '@/lib/ui'

const STEPS: [string, string, string][] = [
  ['/app', 'The corridor at a glance', 'Every finding sits at its real chainage on the road. Change the corridor at the top right.'],
  ['/review', 'A DPR goes in', 'PRAMAAN reads the package and runs its checks: extraction, technical, schedules, completeness and cost.'],
  ['/observations', 'Findings come out, with proof', 'Each finding opens on the page it came from. Press A to accept, R to reject and U to undo: the officer decides.'],
  ['/drawings', 'Drawings are read too', 'Spans and clearances on the drawings are compared with the schedules.'],
  ['/twins/bridge', 'The design becomes a model', 'Pick a bridge, take it apart, and see where the schedule and the drawing disagree.'],
  ['/twins/safety', 'Ask the model a question', 'Drag the speed. Curves turn red when they need more grip than the limit.'],
  ['/twins/time', 'See it being built', 'Press Play to watch the programme. Site progress here is simulated.'],
  ['/accuracy', 'How often it is right', 'Measured on errors planted in synthetic DPRs, misses included. It has not been measured on a real DPR yet.'],
  ['/brief', 'One page for the decision', 'Print this for the person who signs.'],
]

/** a guided walk through the app: it moves between pages while the page itself stays usable */
export function Tour() {
  const { tour, setTour } = useUi()
  const nav = useNavigate()
  const step = tour === null ? null : STEPS[tour]
  useEffect(() => { if (step) nav(step[0]) }, [step, nav])
  useEffect(() => {
    if (tour === null) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setTour(null) }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [tour, setTour])
  if (!step || tour === null) return null
  const last = tour === STEPS.length - 1
  return (
    <section aria-label="Guided tour" aria-live="polite" className="plate fixed bottom-20 left-4 z-[55] w-[min(340px,calc(100vw-32px))] border-l-4 !border-l-saf p-4 text-ink print:hidden lg:left-[232px]">
      <div className="flex items-center justify-between text-[12px] text-ink-3"><span className="num">{tour + 1} of {STEPS.length}</span><button aria-label="End the tour" onClick={() => setTour(null)} className="hover:text-ink"><X size={16} /></button></div>
      <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em]">{step[1]}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{step[2]}</p>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary btn-sm" onClick={() => setTour(last ? null : tour + 1)}>{last ? 'Finish' : 'Next'}</button>
        {tour > 0 && <button className="btn btn-sm" onClick={() => setTour(tour - 1)}>Back</button>}
      </div>
    </section>
  )
}
