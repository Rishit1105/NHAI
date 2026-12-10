import type { Grounding } from '@/lib/api'
import { useT } from '@/lib/i18n'

const POINTS: [keyof Grounding['points'], string][] = [
  ['document', 'Document'], ['chapter', 'Chapter'], ['page', 'Page or cell'], ['table', 'Table or drawing'],
  ['found', 'Value found'], ['requirement', 'Requirement and clause'], ['action', 'Action'],
]

/** seven dots: which of NHAI's evidence points a finding carries */
export function GroundingDots({ g, labels = false }: { g?: Grounding; labels?: boolean }) {
  const t = useT()
  if (!g) return null
  const tip = POINTS.map(([k, l]) => `${g.points[k] ? '✓' : '✗'} ${t(l)}`).join('\n')
  return (
    <span className="inline-flex items-center gap-1.5" title={tip} aria-label={`${g.score} ${t('of')} ${g.of} ${t('evidence points')}`}>
      <span className="inline-flex gap-[3px]">
        {POINTS.map(([k]) => (
          <span key={k} className={`h-[7px] w-[7px] rounded-full ${g.points[k] ? 'bg-ok' : 'border border-crit bg-crit-tint'}`} />
        ))}
      </span>
      {labels && <span className={`num text-[11.5px] font-semibold ${g.complete ? 'text-ok' : 'text-crit'}`}>{g.score}/{g.of}</span>}
    </span>
  )
}

/** the full checklist, for the details panel */
export function GroundingList({ g }: { g?: Grounding }) {
  const t = useT()
  if (!g) return null
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
      {POINTS.map(([k, l]) => (
        <li key={k} className="flex items-center gap-1.5">
          <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold text-white ${g.points[k] ? 'bg-ok' : 'bg-crit'}`}>{g.points[k] ? '✓' : '!'}</span>
          <span className={g.points[k] ? 'text-ink-2' : 'font-semibold text-crit'}>{t(l)}</span>
        </li>
      ))}
    </ul>
  )
}
