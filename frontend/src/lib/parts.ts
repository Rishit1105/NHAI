import type { Crew, Eta, SiteIssue, Structure, TwinModel, TwinState } from './api'

/**
 * Every assessable part of a corridor, with a stable code a site engineer can say out loud:
 *   RW-014  road works package (one 500 m stretch of the AI-MC feed)
 *   VUP-02  structure, numbered by kind in chainage order
 */

export type PartStatus = 'complete' | 'in_progress' | 'stalled' | 'not_started'
export interface PartInfo {
  pid: string
  code: string
  type: 'road' | 'structure'
  kind: string
  name: string
  from: number
  to: number
  ch: number
  progress: number
  status: PartStatus
  /** what is being built now, e.g. "WMM" or "Superstructure" */
  stage: string
  working: boolean
  crews: Crew[]
  stretch?: TwinModel['stretches'][number]
  layerP?: Record<string, number>
  structure?: Structure
  stageP?: Record<string, number>
  eta?: Eta
  issues: SiteIssue[]
  delayed: boolean
}

export const ROAD_KIND_NAME: Record<string, string> = {
  standard: 'Embankment section', high_embankment: 'High embankment', cutting: 'Cutting', depressed: 'Depressed section',
  builtup: 'Built-up section', service: 'With service roads', rs_approach: 'Structure approach', flyover: 'Flyover section',
}
export const STRUCT_PREFIX: Record<string, string> = {
  vup: 'VUP', lvup: 'LVUP', pup: 'PUP', major_bridge: 'MJB', minor_bridge: 'MNB', flyover: 'FLY', box_culvert: 'BXC', pipe_culvert: 'PC',
  rob: 'ROB', rub: 'RUB', interchange: 'INT',
}
export const STRUCT_NAME: Record<string, string> = {
  vup: 'Vehicular underpass', lvup: 'Light vehicular underpass', pup: 'Pedestrian underpass', major_bridge: 'Major bridge', minor_bridge: 'Minor bridge',
  flyover: 'Flyover', box_culvert: 'Box culvert', pipe_culvert: 'Pipe culvert', rob: 'Road over bridge', rub: 'Road under bridge', interchange: 'Interchange',
}
export const STATUS_LABEL: Record<PartStatus, string> = { complete: 'Complete', in_progress: 'In progress', stalled: 'Work stopped', not_started: 'Not started' }
export const STATUS_DOT: Record<PartStatus, string> = { complete: '#3f7d4e', in_progress: '#0b6b3a', stalled: '#b3261e', not_started: '#a3abb5' }

const cache = new WeakMap<object, Map<object | null, PartInfo[]>>()

export function buildParts(m: TwinModel, st: TwinState | null): PartInfo[] {
  let byState = cache.get(m)
  if (!byState) { byState = new Map(); cache.set(m, byState) }
  const hit = byState.get(st)
  if (hit) return hit
  const layers = m.layers.map(l => l.key)
  const labelOf = new Map(m.layers.map(l => [l.key, l.label]))
  const sp = new Map((st?.stretches ?? []).map(s => [s.id, s.p]))
  const ss = new Map((st?.structures_state ?? []).map(s => [s.id, s]))
  const crews = st?.crews ?? []
  const out: PartInfo[] = []
  const etaS = new Map((st?.stretches ?? []).map(s => [s.id, s]))
  const etaT = new Map((st?.structures_state ?? []).map(s => [s.id, s]))
  const byRef = new Map<string, SiteIssue[]>()
  for (const x of st?.issues ?? []) byRef.set(x.ref, [...(byRef.get(x.ref) ?? []), x])
  const eta = (e: Partial<Eta> | undefined): Eta | undefined => (e && e.eta ? (e as Eta) : undefined)
  const status = (progress: number, active: boolean, iss: SiteIssue[]): PartStatus =>
    progress >= 0.999 ? 'complete' : iss.some(i => i.type === 'stoppage' && i.status === 'open') ? 'stalled' : progress <= 0.001 && !active ? 'not_started' : 'in_progress'

  m.stretches.forEach((s, i) => {
    const p = sp.get(s.id) ?? {}
    const progress = layers.reduce((acc, k) => acc + (p[k] ?? 0), 0) / layers.length
    const cur = layers.find(k => (p[k] ?? 0) < 0.999)
    const inRange = crews.filter(c => c.type === 'layer' && c.ch >= s.from && c.ch < s.to)
    const code = `RW-${String(i + 1).padStart(3, '0')}`
    const iss = byRef.get(s.id) ?? [], e = eta(etaS.get(s.id))
    out.push({
      pid: code, code, type: 'road', kind: s.kind, name: ROAD_KIND_NAME[s.kind] ?? 'Road section',
      from: s.from, to: s.to, ch: (s.from + s.to) / 2, progress, status: status(progress, inRange.length > 0, iss),
      stage: cur ? (labelOf.get(cur) ?? cur) : 'Handed over', working: inRange.length > 0, crews: inRange, stretch: s, layerP: p,
      eta: e, issues: iss, delayed: (e?.delay_days ?? 0) > 14 && progress < 0.999,
    })
  })

  const counters = new Map<string, number>()
  const sorted = [...m.structures].sort((x, y) => x.ch - y.ch)
  const many = new Map<string, number>()
  for (const s of sorted) many.set(s.kind, (many.get(s.kind) ?? 0) + 1)
  for (const s of sorted) {
    const n = (counters.get(s.kind) ?? 0) + 1
    counters.set(s.kind, n)
    const pre = STRUCT_PREFIX[s.kind] ?? s.kind.slice(0, 3).toUpperCase()
    const code = `${pre}-${String(n).padStart((many.get(s.kind) ?? 0) > 99 ? 3 : 2, '0')}`
    const state = ss.get(s.id)
    const progress = state?.overall ?? 0
    const stages = m.struct_stages
    const cur = stages.find(g => (state?.p[g] ?? 0) < 0.999)
    const half = Math.max(6, s.length / 2)
    const inRange = crews.filter(c => c.type === 'struct' && c.sid === s.id)
    const iss = byRef.get(s.id) ?? [], e = eta(etaT.get(s.id))
    out.push({
      pid: code, code, type: 'structure', kind: s.kind, name: s.label || STRUCT_NAME[s.kind] || 'Structure',
      from: s.ch - half, to: s.ch + half, ch: s.ch, progress, status: status(progress, inRange.length > 0, iss),
      stage: cur ?? 'Complete', working: inRange.length > 0, crews: inRange, structure: s, stageP: state?.p ?? {},
      eta: e, issues: iss, delayed: (e?.delay_days ?? 0) > 14 && progress < 0.999,
    })
  }
  byState.clear()
  byState.set(st, out)
  return out
}

/** structures big enough to be worth a tag on the twin (culverts are listed but not tagged) */
export const isMajor = (p: PartInfo) => p.type === 'structure' && !p.kind.includes('culvert')

/** "in 3 months", "in 12 days", for a duration in (simulated) days */
export function fmtDays(d: number) {
  if (d <= 0) return 'done'
  if (d < 1.5) return '1 day'
  if (d < 45) return `${Math.round(d)} days`
  if (d < 550) return `${Math.round(d / 30.4)} months`
  return `${(d / 365).toFixed(1)} years`
}
export function fmtDate(iso?: string) {
  if (!iso) return '—'
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
