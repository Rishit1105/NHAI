export type Severity = 'Critical' | 'Major' | 'Minor' | 'Advisory'

export interface Evidence {
  doc: string; doc_title: string; file: string; page?: number; table?: string; row_text?: string
  boxes?: number[][]; label?: string; value?: unknown; search?: string; sheet?: string; cell?: string; chapter?: string
}
export interface Grounding { points: Record<'document' | 'chapter' | 'page' | 'table' | 'found' | 'requirement' | 'action', boolean>; score: number; of: number; complete: boolean; missing: string[] }
export interface SeverityWhy { severity: string; meaning: string; set_by: string; margin: { found: number; required: number; difference: number; percent: number } | null }
export interface IssueGroup { id: string; rule_id: string; rule_title: string; pattern: string; title: string; example: string; severity: Severity; count: number; area: string; ch_from: number | null; ch_to: number | null; obs: string[]; status: Record<string, number>; decided: number }
export interface Requirement { id?: string; code: string; clause: string; title: string; text: string; values?: Record<string, unknown>; verified_from?: string }
export interface Review { obs_id: string; status: string; severity: string | null; comment: string; officer: string; updated: number }
export interface Observation {
  id: string; rule_id: string; rule_title: string; area: string; area_label: string; severity: Severity; severity_final: Severity
  title: string; observation: string; evidence: Evidence[]; requirement: Requirement; action: string
  ch_from: number | null; ch_to: number | null; confidence: number; status: string; machine_generated: boolean
  extracted?: unknown; expected?: unknown; review?: Review | null
  grounding?: Grounding; severity_why?: SeverityWhy
}
export interface RuleStat { id: string; title: string; area: string; area_label: string; clause: Requirement; description: string; checks: number; passed: number; observations: number; seconds?: number }
export interface DocInfo { file: string; role: string; title: string; pages: number; kind: string; size?: number; sha1?: string; entities?: number }
export interface ReviewData {
  package: { name: string; documents: DocInfo[]; [k: string]: unknown }
  summary: { checks: number; passed: number; by_severity: Record<Severity, number>; by_area: Record<string, number>; documents: number; pages: number; seconds: number; entities: number; issues?: number; ungrounded?: number }
  rules: RuleStat[]
  observations: Observation[]
  groups?: IssueGroup[]
  cid?: string
  synthetic?: boolean
}

export type CoverStatus = 'finding' | 'checked' | 'extracted' | 'read' | 'failed' | 'unread' | 'blank'
export interface CoverageTile { key: number | string; label: string; status: CoverStatus; units: number; finding: number; checked: number; extracted: number; read: number; note: string | null }
export interface CoverageDoc { file: string; role: string; role_label: string; ext: string; tiles: CoverageTile[]; lines: number; finding: number; checked: number; extracted: number; read: number }
export interface CoverageItem { kind: string; file: string; page: number | null; sheet: string | null; cell: string | null; what: string; conf: number | null; boxes: number[][] }
export interface CoveragePage { file: string; page: number; pages: number; width: number; height: number; lines: { box: number[]; text: string; status: CoverStatus; obs: string | null }[] }

export interface OverrunInput {
  name: string; agency: string; state: string; cost_cr: number; duration_months: number
  length_km?: number | null; lanes?: number | null
  greenfield?: boolean | null; bypass?: boolean | null; bridge?: boolean | null; elevated?: boolean | null; tunnel?: boolean | null
  hill_road?: boolean | null; rehab?: boolean | null; balance_work?: boolean | null; package?: boolean | null
  paved_shoulder?: boolean | null; bharatmala?: boolean | null; connectivity?: boolean | null
}
export interface OverrunDriver { feature: string; label: string; text: string; months?: number; p_late_pts?: number; pts?: number }
export interface OverrunOut {
  planned_months: number
  finish_months: { p10: number; median: number; p90: number }
  delay_months: { p10: number; median: number; p90: number }
  p_delay_over_12m: number; p_on_time: number; p_cost_overrun: number; expected_cost_overrun_pct: number
  drivers: OverrunDriver[]; cost_drivers: OverrunDriver[]; curve: { month: number; p_done: number }[]
  risk: 'High' | 'Medium' | 'Low'; features: Record<string, unknown>
}
export interface OverrunInfo {
  trained: string; source: string; reports: string[]; n_projects: number; n_project_months: number; n_completions: number
  n_censored: number; n_late_resolved: number; by_agency: Record<string, number>; labels: Record<string, string>
  categories: { agency: string[]; state: string[] }
  metrics: Record<string, number>; calibration: { predicted: number; observed: number; n: number }[]
  importance: { feature: string; label: string; months: number }[]
  cost_overrun_when_it_happens: { median_pct: number; p90_pct: number }
}

export interface Corridor {
  id: string; name: string; ref: string; state: string; lanes: string; mode: string; stage: string; source: string
  ch_start: number; ch_end: number; length_m: number; physical: number; planned: number; workers: number; machines: number
  fronts: number; day: number; weather: string; structures: number; ref_share: number; issues_open?: number
}
export interface Geometry { id: string; origin: [number, number]; points: [number, number, number, number, number][]; bbox: number[] }
export interface Structure { id: string; kind: string; label: string; ch: number; spans: [number, number][]; length: number; clearance: number | null; source: string }
export interface Segment { from: number; to: number; tcs: string; desc: string; kind: string; overlay?: boolean }
export interface SideRoad { kind: string; label: string; from: number; to: number; lhs: boolean; rhs: boolean; width: number }
export interface Layer { key: string; label: string; unit: string; color: string }
export interface TwinModel {
  id: string; meta: Omit<Corridor, 'physical' | 'planned' | 'workers' | 'machines' | 'fronts' | 'day' | 'weather' | 'structures'>
  layout_source: string; segments: Segment[]; structures: Structure[]; side_roads: SideRoad[]
  stretches: { id: string; from: number; to: number; kind: string; emb_height: number; qty: Record<string, number> }[]
  layers: Layer[]; struct_stages: string[]
  observations: { id: string; severity_final: Severity; title: string; ch_from: number; ch_to: number | null; area: string; rule_id: string; status: string }[]
}
export interface Crew { type: 'layer' | 'struct'; key: string; ch: number; p: number; crew: string; workers: number; machines: string[]; stage?: string; kind?: string; sid?: string; from?: number; to?: number }
export interface Eta { eta_days: number; eta: string; planned: string; delay_days: number; start: string }
export interface SiteIssue {
  ref: string; kind: 'road' | 'structure'; ch: number; layer: string; type: 'stoppage' | 'ncr'; category: string
  severity: 'high' | 'medium' | 'info'; status: 'open' | 'resolved'; title: string; since_day: number; since: string; impact_days: number; clears?: string
}
export interface TwinState {
  id: string; day: number; programme_days: number; weather: string; physical: number; planned: number; road: number; structures: number
  layers: Record<string, { done: number; total: number; p: number }>; active_fronts: number; crews: Crew[]
  workers_on_site: number; machines_on_site: number
  events: { t: number; day: number; type: string; ch?: number; text: string }[]
  fronts?: { type: string; key: string; ch: number; p: number }[]
  stretches?: ({ id: string; from: number; to: number; p: Record<string, number> } & Partial<Eta>)[]
  structures_state?: ({ id: string; p: Record<string, number>; overall: number } & Partial<Eta>)[]
  date?: string; appointed?: string; completion?: string; issues_open?: number
  issues?: SiteIssue[]
}

export type AdvisorInput = {
  purpose: 'new' | 'rehab' | 'repair'; msa: number | null; cvpd: number; growth: number; design_life: number; lanes: number
  cbr: number; max_temp: number; rainfall: number; terrain: 'plain' | 'rolling' | 'hilly'; water_table: number; flood_prone: boolean
  emb_height: number; aggregates_scarce: boolean; flyash_km: number; rap_available: boolean
  iri: number; cracking: number; rutting: number; ravelling: number; potholes: number; deflection: number; age: number
}
export interface PavLayer { layer: string; mm: number; spec: string }
export interface AdvisorOut {
  inputs: AdvisorInput; design_msa: number
  materials: { item: string; choice: string; clause: string; why: string }[]
  assumptions: string[]
  decision: { action: string; headline: string; reasons: string[]; confidence: 'high' | 'medium' | 'low'; clause?: string }
  design?: { type: string; layers: PavLayer[]; cost_cr_km: number } | null
  alternatives?: { name: string; initial_cr_km: number; lcc_cr_km: number; chosen: boolean; layers: PavLayer[] }[]
  check?: { tensile_strain_micro: number; vertical_strain_micro: number; fatigue_life_msa: number; rutting_life_msa: number; required_msa: number; subgrade_mr: number; granular_mr: number }
  treatment?: { action: string; detail: string; cost_cr_km: number; clause: string }
  prediction: { years: number[]; do_nothing: number[]; treated: number[]; trigger_iri: number; next_intervention_year: number | null; note: string; renewals: number[] }
}

async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init)
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}`)
  return r.json() as Promise<T>
}

/* ── submission documents (/api/submission) ── */
export interface Submission {
  deliverables: { no: number; title: string }[]
  files: { key: string; title: string; about: string; deliverable: number; type: string; size: number | null }[]
  matrix: { group: string; requirement: string; status: 'done' | 'partial'; met: string; short: string; page: string }[]
  numbers: Record<string, string | number> | null
}

/* ── memo text for a finding (/api/draft) ── */
export interface Draft {
  source: 'model' | 'template'; observation: string; action: string; model: string | null; written: number | null
  parts: { observation: 'model' | 'rule'; action: 'model' | 'rule' }
  checked: { text: string; kind: string }[]; problems: { text: string; why: string }[]; rejected: { observation: string; action: string } | null
  llm: { ready: boolean; model: string | null; reason: string | null; command: string | null }
}

/* ── fix proposals and twin stories (/api/fix) ── */
export type Tone = 'good' | 'bad' | 'neutral' | 'info'
export interface FixMetric { label: string; value: string; tone: Tone }
export interface FixEffect { label: string; before: string; after: string; tone: Tone; note: string }
export interface FixOption { key: string; label: string; verdict: string; cost_cr: number; effects: FixEffect[]; pros: string[]; cons: string[]; recommended: boolean }
export type StoryView = 'high' | 'oblique' | 'top' | 'side' | 'close' | 'driver'
export interface StoryCam { ch: number; view: StoryView; dist: number }
export type Overlay =
  | { id: string; type: 'path' | 'area'; pts: [number, number][]; color: string; width?: number; label?: string }
  | { id: string; type: 'band'; a: number; b: number; color: string; offset?: number; width?: number; label?: string }
  | { id: string; type: 'wall'; a: number; b: number; offset: number; h0: number; h1: number; color: string; label?: string }
  | { id: string; type: 'grade'; pts: [number, number][]; color: string; label?: string }
  | { id: string; type: 'stack'; ch: number; offset: number; layers: { name: string; mm: number; color: string }[]; title: string; tone: Tone }
  | { id: string; type: 'marker'; ch: number; offset: number; text: string; tone: Tone }
export interface StoryStep { title: string; text: string; cam: StoryCam; show: string[]; metrics: FixMetric[] }
export interface Story { ch: number; range: [number, number]; overlays: Overlay[]; steps: StoryStep[] }
export interface Fix {
  obs: { id: string; rule_id: string; rule_title: string; severity_final: Severity; title: string; observation: string; ch_from: number | null; ch_to: number | null; action: string; status: string; clause: string }
  cid: string; kind: string; located: boolean; title: string; summary: string; numbers: FixMetric[]; options: FixOption[]
  recommendation: { key: string; why: string }; basis: string[]; rates_note: string; story: Story | null
}

/* ── conclusive report (/api/report/summary) ── */
export type Rag = 'red' | 'amber' | 'green'
export interface ReportCorridor {
  id: string; ref: string; name: string; state: string; mode: string; length_km: number; dpr: boolean
  physical: number; planned: number; variance_pp: number; contract: string | null; forecast: string | null; delay_days: number; rag: Rag
  issues_open: number; stopped: number; cats: Record<string, number>; conclusion: string; scurve: { t: number; planned: number; actual: number | null }[]
}
export interface ReportTop { id: string; severity: Severity; rule: string; title: string; ch: string; fix: string; option: string; cost_cr: number | null }
export interface ReportSummary {
  generated: string; corridors: ReportCorridor[]; length_km: number; physical: number; planned: number; issues_open: number; stopped: number
  cats: Record<string, number>; cat_list: string[]; rag: Partial<Record<Rag, number>>; findings: string[]; actions: string[]
  dpr: null | { package: string; summary: ReviewData['summary']; matrix: Record<string, Record<Severity, number>>; top: ReportTop[]; verdict: [string, Rag, string]; decided: number; total: number }
}

/* ── risk explanation drawn on the DPR page (/api/risk) ── */
export interface Risk {
  id: string; severity: Severity; level: string; meaning: string; area: string; title: string
  found: string | null; required: string | null; unit: string; gap: string | null; clause: string; clause_title: string; why: string[]
  fix: { title: string; summary: string; option: string | null; cost_cr: number | null; effects: FixEffect[]; story: boolean } | null
  marks: { role: 'found' | 'reference'; label: string; value: string | null }[]
}

/** which corridor's DPR the review pages show (follows the corridor picker) */
// a hosted demo has no real DPR, so it opens on a synthetic one (set at build time)
const DEFAULT_CID: string = import.meta.env.VITE_DEFAULT_CORRIDOR || 'nh753b'
let dprCid = (() => { try { return localStorage.getItem('pramaan.corridor') || DEFAULT_CID } catch { return DEFAULT_CID } })()
export const setDprCid = (cid: string) => { dprCid = cid; try { localStorage.setItem('pramaan.corridor', cid) } catch { /* private mode */ } }
export const getDprCid = () => dprCid
/** review an uploaded package; the corridor picker keeps its own choice */
export const setDprUpload = (cid: string) => { dprCid = cid }

export interface DprRow {
  cid: string; name: string; synthetic: boolean; package: string; documents: number; pages: number; checks: number; passed: number
  findings: number; by_severity: Partial<Record<Severity, number>>; test_checked: number
}

export interface ShapPart { base_logodds: number; logodds: number; p: number; base_p: number; rows: { feature: string; label: string; text: string; logodds: number }[]; window?: [number, number] }
export interface OverrunWhy { cost: ShapPart; time: ShapPart; method: string }

export interface MatrixCell { value: number; display: string; ev: Evidence[]; note: string | null }
export interface MatrixRow {
  key: string; group: string; label: string; unit: string; tolerance: number; compare: 'equal' | 'floor'
  covered_by: string[]; status: 'agree' | 'conflict' | 'single' | 'missing'; odd: string[]; spread: number | null
  cells: Record<string, MatrixCell>; sources: string[]; obs: string[]
}
export interface Matrix {
  cid: string; synthetic: boolean; package: string; groups: string[]
  columns: { role: string; label: string; title: string; present: boolean; stated: number }[]
  rows: MatrixRow[]
  summary: { parameters: number; compared: number; conflicts: number; agree: number; single: number; missing: number; cells: number; documents: number }
}

export interface CompItem { id: string; rule_id: string; title: string; severity: Severity; ch_from: number | null; ch_to: number | null; action: string; stage: string; stage_label: string; reply: string; note: string; by: string; updated: number; age_days: number; rounds: number; next: string[] }
export interface CompBoard { stages: { key: string; label: string; count: number }[]; items: CompItem[]; open: number; closed: number; cid: string; synthetic: boolean }

export const api = {
  consistency: () => j<Matrix>(`/api/consistency?cid=${dprCid}`),
  compliance: () => j<CompBoard>(`/api/compliance?cid=${dprCid}`),
  moveCompliance: (id: string, body: { stage: string; reply?: string; note?: string; by?: string }) =>
    j<{ stage: string }>(`/api/compliance/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  importReplies: (file: File) => { const f = new FormData(); f.append('cid', dprCid); f.append('file', file); return j<{ replied: string[]; skipped: { id: string; why: string }[] }>('/api/compliance/sheet', { method: 'POST', body: f }) },
  decideGroup: (obs_ids: string[], status: string, officer: string) =>
    j<Review[]>('/api/review/group', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ obs_ids, status, officer }) }),
  dprs: () => j<DprRow[]>('/api/dprs'),
  risk: (obs: string) => j<Risk>(`/api/risk/${obs}`),
  reportSummary: () => j<ReportSummary>('/api/report/summary'),
  submission: () => j<Submission>('/api/submission'),
  draft: (obs: string) => j<Draft>(`/api/draft/${obs}`),
  writeDraft: (obs: string) => j<Draft>(`/api/draft/${obs}`, { method: 'POST' }),
  fix: (obs: string) => j<Fix>(`/api/fix/${obs}`),
  fixCoverage: () => j<Record<string, boolean>>(`/api/fix?cid=${dprCid}`),
  review: (cid = dprCid) => j<ReviewData>(`/api/review?cid=${cid}`),
  extracted: <T = any>(role: string) => j<T>(`/api/extracted?role=${role}&cid=${dprCid}`),
  coverage: () => j<{ docs: CoverageDoc[]; queue: CoverageItem[] }>(`/api/coverage?cid=${dprCid}`),
  coveragePage: (file: string, page: number) => j<CoveragePage>(`/api/coverage/page?file=${encodeURIComponent(file)}&page=${page}&cid=${dprCid}`),
  setReview: (id: string, body: { status: string; comment?: string; severity?: string | null; officer?: string }) =>
    j<Review>(`/api/review/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  audit: (obs?: string) => j<any[]>(`/api/audit${obs ? `?obs_id=${obs}` : ''}`),
  codes: () => j<any[]>('/api/codes'),
  benchmark: (refresh = false) => j<any>(`/api/benchmark${refresh ? '?refresh=true' : ''}`),
  corridors: () => j<Corridor[]>('/api/twin/corridors'),
  model: (cid: string) => j<TwinModel>(`/api/twin/${cid}/model`),
  geometry: (cid: string) => j<Geometry>(`/api/twin/${cid}/geometry?step=20`),
  state: (cid: string) => j<TwinState>(`/api/twin/${cid}/state`),
  scurve: (cid: string) => j<{ day: number; planned: number; actual: number | null }[]>(`/api/twin/${cid}/scurve`),
  advisorDefaults: (q: Record<string, string | number | undefined>) =>
    j<AdvisorInput>(`/api/advisor/defaults?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))}`),
  advise: (x: AdvisorInput) => j<AdvisorOut>('/api/advisor', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }),
  chatHealth: () => j<{ llm: boolean; model: string; embeddings: boolean; docs: number }>('/api/chat/health'),
  reset: () => j<{ ok: boolean }>('/api/twin/reset', { method: 'POST' }),
  speed: (v: number) => j<{ speed: number }>(`/api/twin/speed?days_per_sec=${v}`, { method: 'POST' }),
  runSample: () => j<{ job: string }>(`/api/jobs/run-sample?cid=${dprCid}`, { method: 'POST' }),
  overrunInfo: () => j<OverrunInfo>('/api/overrun/info'),
  overrunPrefill: (cid: string) => j<{ cid: string; inputs: OverrunInput; sources: Record<string, string>; synthetic: boolean }>(`/api/overrun/prefill?cid=${cid}`),
  overrunExplain: (x: OverrunInput) => j<OverrunWhy>('/api/overrun/explain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }),
  overrunCalibration: () => j<Record<'late12' | 'cost', { n: number; brier: number | null; ece: number | null; base_rate: number }>>('/api/overrun/calibration'),
  overrun: (x: OverrunInput) => j<OverrunOut>('/api/overrun/predict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }),
  sheet: (file: string, sheet: string, cell: string, full = false) =>
    j<{ sheet: string; origin: [number, number]; cols: string[]; rows: any[][]; highlight: string[] }>(
      `/api/evidence/sheet?file=${encodeURIComponent(file)}&sheet=${encodeURIComponent(sheet)}&cell=${encodeURIComponent(cell)}&cid=${dprCid}${full ? '&full=true' : ''}`),
}

export function pageUrl(e: Evidence, opts: { crop?: boolean; zoom?: number; plain?: boolean } = {}) {
  const q = new URLSearchParams({ file: e.file, page: String(e.page ?? 1), cid: dprCid })
  if (e.boxes?.length) q.set('boxes', JSON.stringify(e.boxes))
  if (e.search) q.set('search', e.search)
  if (opts.crop) q.set('crop', 'true')
  if (opts.zoom) q.set('zoom', String(opts.zoom))
  if (opts.plain) q.set('plain', 'true')
  return `/api/evidence/page?${q}`
}

export function wsUrl(path: string) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${location.host}${path}`
}
