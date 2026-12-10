import { Table2, Workflow, ArrowLeftRight, BadgeCheck, BookOpen, Library, Map, Network, Box, CalendarClock, ClipboardCheck, ChartColumn, Database, SlidersHorizontal, FileCheck2, FileSearch, FileText, FolderOpen, GitCompare, Grid3x3, HardHat, LandPlot, Leaf, LayoutDashboard, Lightbulb, MessageSquareQuote, PencilRuler, Route, ShieldAlert, TrendingUp, Users, type LucideIcon } from 'lucide-react'

export interface NavItem { to: string; label: string; sub: string; icon: LucideIcon; match?: string[] }
export const NAV: { title: string; items: NavItem[] }[] = [
  { title: 'Appraise', items: [
    { to: '/app', label: 'Overview', sub: 'The corridor at a glance', icon: LayoutDashboard },
    { to: '/consistency', label: 'Consistency matrix', sub: 'One parameter, every document', icon: Table2 },
    { to: '/review', label: 'DPR review', sub: 'Run the five checks', icon: FileSearch },
    { to: '/observations', label: 'Observations', sub: 'Findings and officer decisions', icon: ClipboardCheck },
    { to: '/ask', label: 'Ask the DPR', sub: 'Questions answered from its pages', icon: MessageSquareQuote },
    { to: '/revisions', label: 'Revisions', sub: 'What the consultant fixed between versions', icon: GitCompare },
    { to: '/safety', label: 'Safety audit', sub: 'Where the design could cause crashes', icon: ShieldAlert },
    { to: '/land', label: 'Land', sub: 'How much has to be acquired', icon: LandPlot },
    { to: '/drawings', label: 'Drawings', sub: 'GADs and cross sections against the schedules', icon: PencilRuler },
    { to: '/coverage', label: 'Coverage', sub: 'What was read and checked on every page', icon: Grid3x3 },
    { to: '/agents', label: 'Agentic review', sub: 'Planner, extractors, checker, critic, writer', icon: Workflow },
  ] },
  { title: 'Digital twins', items: [
    { to: '/twins', label: 'Twins', sub: 'Bridge, pavement, flood, safety and 4D', icon: Box },
    { to: '/progress', label: 'Live site', sub: 'Construction as it advances', icon: HardHat, match: ['/progress', '/part'] },
    { to: '/overlay', label: 'Design on imagery', sub: 'Structures, crossings and heritage on the map', icon: Map },
    { to: '/corridors', label: 'Corridors', sub: 'Every corridor loaded', icon: Route },
  ] },
  { title: 'Decide', items: [
    { to: '/forecast', label: 'Overrun forecast', sub: 'Likely delay and cost', icon: TrendingUp },
    { to: '/carbon', label: 'Carbon', sub: 'CO₂ in the materials, and savings', icon: Leaf },
    { to: '/insights', label: 'Dashboard', sub: 'Every review at a glance', icon: ChartColumn },
    { to: '/workload', label: 'Workload', sub: 'Deadlines and who is deciding', icon: CalendarClock },
    { to: '/warehouse', label: 'Warehouse', sub: 'SQL across every review', icon: Database },
    { to: '/rulepacks', label: 'Rule packs', sub: 'Which rules run, and how strictly', icon: SlidersHorizontal },
    { to: '/consultants', label: 'Consultants', sub: 'Who submits careful DPRs', icon: Users },
    { to: '/advisor', label: 'Advisor', sub: 'Pavement design and repair', icon: Lightbulb, match: ['/advisor', '/story'] },
    { to: '/brief', label: 'Executive brief', sub: 'The appraisal on one page', icon: FileText },
    { to: '/reports', label: 'Reports', sub: 'Export the appraisal', icon: FolderOpen },
    { to: '/exchange', label: 'NHAI systems', sub: 'Files for PMIS, eOffice, Gati Shakti, Bhoomi Rashi', icon: ArrowLeftRight },
  ] },
  { title: 'Reference', items: [
    { to: '/codes', label: 'Code library', sub: 'IRC and MoRTH clauses behind every rule', icon: BookOpen },
    { to: '/graph', label: 'Knowledge graph', sub: 'Codes, rules, documents and DPRs, connected', icon: Network },
    { to: '/accuracy', label: 'Accuracy', sub: 'How often the checks catch seeded errors', icon: BadgeCheck },
    { to: '/data', label: 'Data and licences', sub: 'Every outside source and its terms', icon: Library },
    { to: '/submission', label: 'Submission', sub: 'Documents, and what NHAI asked for', icon: FileCheck2 },
  ] },
]
export const isOn = (it: NavItem, path: string) => (it.match ?? [it.to]).some(p => path === p || path.startsWith(p + '/'))
export const pageOf = (path: string) => NAV.flatMap(g => g.items.map(i => ({ group: g.title, ...i }))).find(i => isOn(i, path))
