import { FolderInput, Workflow, ArrowLeftRight, BadgeCheck, BookOpen, Library, Map, Network, Box, CalendarClock, ClipboardCheck, ChartColumn, Database, SlidersHorizontal, FileCheck2, FileSearch, FileText, FolderOpen, GitCompare, Grid3x3, HardHat, Inbox, LandPlot, LayoutGrid, Leaf, LayoutDashboard, Lightbulb, MessageSquareQuote, PencilRuler, Route, ScrollText, ShieldAlert, Sparkles, Table2, TrendingUp, Users, Zap, type LucideIcon, Repeat, Ruler, ListChecks, Clapperboard, Trees, MoveHorizontal, Landmark } from 'lucide-react'

export interface NavItem {
  to: string; label: string; sub: string; icon: LucideIcon; match?: string[]
  /** the problem-statement clause the page serves, shown in the feature launcher */
  ps?: string
}
export interface Workspace { key: string; title: string; sub: string; icon: LucideIcon; items: NavItem[]; beyond?: boolean }

/** Six workspaces, in the order an officer works, plus the pages outside the brief. */
export const WORKSPACES: Workspace[] = [
  { key: 'inbox', title: 'Inbox', sub: 'DPRs in, revisions, deadlines', icon: Inbox, items: [
    { to: '/app', label: 'Overview', sub: 'The DPR at a glance', icon: LayoutDashboard },
    { to: '/intake', label: 'Intake', sub: 'DPRs arriving in the shared folder', icon: FolderInput },
    { to: '/workload', label: 'Workload', sub: 'Deadlines and who is deciding', icon: CalendarClock },
    { to: '/revisions', label: 'Revisions', sub: 'What the consultant fixed between versions', icon: GitCompare, ps: 'v' },
    { to: '/corridors', label: 'Corridors', sub: 'Every DPR loaded', icon: Route },
  ] },
  { key: 'review', title: 'Review', sub: 'The five checks, across documents', icon: FileSearch, items: [
    { to: '/clearances', label: 'Clearance register', sub: 'Forest, sanctuary, railway and canal consents', icon: Trees, ps: 'iv' },
    { to: '/tor', label: 'Package completeness', sub: 'Every deliverable the ToR asks for', icon: ListChecks, ps: 'iv' },
    { to: '/structures', label: 'Structure cards', sub: 'One structure across every document', icon: Landmark, ps: 'iii' },
    { to: '/chainage', label: 'Chainage equation', sub: 'Existing km to design chainage', icon: MoveHorizontal, ps: 'iii' },
    { to: '/sld', label: 'Straight-line diagram', sub: 'The corridor by chainage', icon: Ruler, ps: 'iii' },
    { to: '/consistency', label: 'Consistency matrix', sub: 'One parameter, every document', icon: Table2, ps: 'iii · iv' },
    { to: '/review', label: 'DPR review', sub: 'Run the five checks', icon: FileSearch, ps: 'i–v' },
    { to: '/drawings', label: 'Drawings', sub: 'GADs and cross sections against the schedules', icon: PencilRuler, ps: 'i · iii' },
    { to: '/coverage', label: 'Coverage', sub: 'What was read and checked on every page', icon: Grid3x3, ps: 'i · iv' },
    { to: '/ask', label: 'Ask the DPR', sub: 'Questions answered from its pages', icon: MessageSquareQuote, ps: 'i' },
    { to: '/theatre', label: 'Live review theatre', sub: 'Watch the review happen, rule by rule', icon: Clapperboard, ps: 'v' },
    { to: '/agents', label: 'Agentic review', sub: 'Planner, extractors, checker, critic, writer', icon: Workflow, ps: 'v' },
    { to: '/safety', label: 'Safety audit', sub: 'Where the design could cause crashes', icon: ShieldAlert, ps: 'ii' },
    { to: '/land', label: 'Land', sub: 'How much has to be acquired', icon: LandPlot, ps: 'iv' },
  ] },
  { key: 'observations', title: 'Observations', sub: 'Findings, evidence and decisions', icon: ClipboardCheck, items: [
    { to: '/observations', label: 'Observation register', sub: 'Findings and officer decisions', icon: ClipboardCheck, match: ['/observations', '/story'], ps: 'v' },
    { to: '/compliance', label: 'Compliance loop', sub: 'Memo, reply, verify, close', icon: Repeat, ps: 'v' },
    { to: '/advisor', label: 'Advisor', sub: 'Options to fix a finding', icon: Lightbulb, ps: 'v' },
  ] },
  { key: 'automate', title: 'Rules', sub: 'Codes, circulars and rule packs', icon: Zap, items: [
    { to: '/rulepacks', label: 'Rule packs', sub: 'Which rules run, and how strictly', icon: SlidersHorizontal, ps: 'ii' },
    { to: '/codes', label: 'Code library', sub: 'IRC and MoRTH clauses behind every rule', icon: BookOpen, ps: 'ii' },
  ] },
  { key: 'report', title: 'Report', sub: 'Brief, exports and proof', icon: ScrollText, items: [
    { to: '/brief', label: 'Executive brief', sub: 'The appraisal on one page', icon: FileText, ps: 'v' },
    { to: '/reports', label: 'Reports', sub: 'Export the appraisal', icon: FolderOpen, ps: 'v' },
    { to: '/exchange', label: 'NHAI systems', sub: 'Files for PMIS, eOffice, Gati Shakti, Bhoomi Rashi', icon: ArrowLeftRight },
    { to: '/insights', label: 'Portfolio dashboard', sub: 'Every review at a glance', icon: ChartColumn },
    { to: '/accuracy', label: 'Accuracy', sub: 'How often the checks catch seeded errors', icon: BadgeCheck },
    { to: '/submission', label: 'Submission', sub: 'Documents, and what NHAI asked for', icon: FileCheck2 },
    { to: '/data', label: 'Data and licences', sub: 'Every outside source and its terms', icon: Library },
  ] },
  { key: 'twin', title: 'Twin', sub: 'The corridor in 3-D', icon: Box, items: [
    { to: '/twins', label: 'Twins', sub: 'Bridge, pavement, flood, safety and 4D', icon: Box },
    { to: '/overlay', label: 'Design on imagery', sub: 'Structures, crossings and heritage on the map', icon: Map, ps: 'iv' },
    { to: '/progress', label: 'Live site', sub: 'Construction as it advances (simulated)', icon: HardHat, match: ['/progress', '/part'] },
  ] },
  { key: 'beyond', title: 'Beyond the brief', sub: 'Useful, but outside the problem statement', icon: Sparkles, beyond: true, items: [
    { to: '/forecast', label: 'Overrun forecast', sub: 'Likely delay and cost', icon: TrendingUp },
    { to: '/carbon', label: 'Carbon', sub: 'CO₂ in the materials, and savings', icon: Leaf },
    { to: '/warehouse', label: 'Warehouse', sub: 'SQL across every review', icon: Database },
    { to: '/consultants', label: 'Consultants', sub: 'Who submits careful DPRs', icon: Users },
    { to: '/graph', label: 'Knowledge graph', sub: 'Codes, rules, documents and DPRs, connected', icon: Network },
  ] },
]

/** the feature launcher itself */
export const LAUNCHER: NavItem = { to: '/features', label: 'All features', sub: 'Every feature on one screen', icon: LayoutGrid }

/** kept for the palette and the tour: the same items as flat groups */
export const NAV = WORKSPACES.map(w => ({ title: w.title, items: w.items }))

export const isOn = (it: NavItem, path: string) => (it.match ?? [it.to]).some(p => path === p || path.startsWith(p + '/'))
export const workspaceOf = (path: string) => WORKSPACES.find(w => w.items.some(i => isOn(i, path)))
export const pageOf = (path: string) => {
  if (isOn(LAUNCHER, path)) return { group: 'PRAMAAN', ...LAUNCHER }
  const w = workspaceOf(path)
  const it = w?.items.find(i => isOn(i, path))
  return w && it ? { group: w.title, ...it } : undefined
}
