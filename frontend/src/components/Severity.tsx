import type { Severity } from '@/lib/api'

export const SEVERITIES: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']
export const SEV_HEX: Record<Severity, string> = { Critical: '#b3261e', Major: '#e8710a', Minor: '#b88a00', Advisory: '#3d74b8' }
export const SEV_TINT: Record<Severity, string> = { Critical: 'var(--color-crit-tint)', Major: 'var(--color-major-tint)', Minor: 'var(--color-minor-tint)', Advisory: 'var(--color-adv-tint)' }

/** Shape is the secondary encoding: octagon, triangle, diamond, circle — severity never relies on colour alone. */
export function SevGlyph({ s, size = 12 }: { s: Severity; size?: number }) {
  const c = SEV_HEX[s]
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden className="shrink-0">
      {s === 'Critical' && <polygon points="3.5,0.5 8.5,0.5 11.5,3.5 11.5,8.5 8.5,11.5 3.5,11.5 0.5,8.5 0.5,3.5" fill={c} />}
      {s === 'Major' && <polygon points="6,0.6 11.6,11 0.4,11" fill={c} />}
      {s === 'Minor' && <polygon points="6,0.4 11.6,6 6,11.6 0.4,6" fill={c} />}
      {s === 'Advisory' && <circle cx="6" cy="6" r="5.4" fill={c} />}
    </svg>
  )
}

export function SevBadge({ s, compact = false }: { s: Severity; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold text-ink" style={{ background: SEV_TINT[s] }}>
      <SevGlyph s={s} size={10} />{!compact && s}
    </span>
  )
}
