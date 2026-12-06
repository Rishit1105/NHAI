import type { TwinState } from '@/lib/api'

export const ROAD_LAYERS = ['clearing', 'embankment', 'subgrade', 'gsb', 'wmm', 'dbm', 'bc'] as const
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

/** Thickness of pavement remaining above each completed layer (m) — Schedule B Cl. 5.3.1 minimum crust. */
export const TOP_DROP: Record<number, number> = { 2: 1.05, 3: 0.55, 4: 0.35, 5: 0.1, 6: 0.05, 7: 0 }

export const SURFACE: Record<number, [number, number, number]> = {
  1: [0.55, 0.43, 0.3],   // stripped ground
  2: [0.6, 0.47, 0.32],   // compacted fill
  3: [0.69, 0.57, 0.41],  // subgrade
  4: [0.62, 0.6, 0.56],   // GSB
  5: [0.52, 0.51, 0.49],  // WMM
  6: [0.15, 0.152, 0.16], // DBM
  7: [0.105, 0.108, 0.115],// BC
}

export interface ProgressAt { stage: Stage; drain: boolean; furniture: boolean }

/** Work proceeds along each 500 m package from its start chainage; layer k is done at ch if its completed fraction reaches ch. */
export function progressSampler(state: TwinState | null) {
  const st = state?.stretches ?? []
  return (ch: number): ProgressAt => {
    let lo = 0, hi = st.length - 1, s = null as null | (typeof st)[number]
    while (lo <= hi) {
      const m = (lo + hi) >> 1
      if (ch < st[m].from) hi = m - 1
      else if (ch > st[m].to) lo = m + 1
      else { s = st[m]; break }
    }
    if (!s) return { stage: 0, drain: false, furniture: false }
    const f = (ch - s.from) / Math.max(1, s.to - s.from)
    let stage: Stage = 0
    for (let i = 0; i < ROAD_LAYERS.length; i++) {
      if ((s.p[ROAD_LAYERS[i]] ?? 0) >= f && (s.p[ROAD_LAYERS[i]] ?? 0) > 0) stage = (i + 1) as Stage
      else break
    }
    return { stage, drain: (s.p.drain ?? 0) >= f && s.p.drain > 0, furniture: (s.p.furniture ?? 0) >= f && s.p.furniture > 0 }
  }
}

export function topAt(stage: Stage, frl: number, g: number) {
  if (stage <= 0) return g
  if (stage === 1) return g + 0.04
  return frl - TOP_DROP[stage]
}
