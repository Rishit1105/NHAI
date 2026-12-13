import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { PitchRoot } from './components/Pitch'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import './index.css'
import { PageSkeleton } from './components/Skeleton'
import { Shell } from './components/Shell'

const Landing = lazy(() => import('./pages/Landing'))
const Twins = lazy(() => import('./pages/Twins'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Features = lazy(() => import('./pages/Features'))
const DesignLab = lazy(() => import('./pages/DesignLab'))
const Intake = lazy(() => import('./pages/Intake'))
const Consistency = lazy(() => import('./pages/Consistency'))
const Compliance = lazy(() => import('./pages/Compliance'))
const StraightLine = lazy(() => import('./pages/StraightLine'))
const TorPage = lazy(() => import('./pages/Tor'))
const Theatre = lazy(() => import('./pages/Theatre'))
const Clearances = lazy(() => import('./pages/Clearances'))
const ChainageEquation = lazy(() => import('./pages/ChainageEquation'))
const Structures = lazy(() => import('./pages/Structures'))
const Review = lazy(() => import('./pages/Review'))
const Coverage = lazy(() => import('./pages/Coverage'))
const Drawings = lazy(() => import('./pages/Drawings'))
const Observations = lazy(() => import('./pages/Observations'))
const Codes = lazy(() => import('./pages/Codes'))
const Accuracy = lazy(() => import('./pages/Accuracy'))
const DataSources = lazy(() => import('./pages/DataSources'))
const Overlay = lazy(() => import('./pages/Overlay'))
const Graph = lazy(() => import('./pages/Graph'))
const Exchange = lazy(() => import('./pages/Exchange'))
const Agents = lazy(() => import('./pages/Agents'))
const Progress = lazy(() => import('./pages/Progress'))
const Corridors = lazy(() => import('./pages/Corridors'))
const Reports = lazy(() => import('./pages/Reports'))
const Part = lazy(() => import('./pages/Part'))
const Advisor = lazy(() => import('./pages/Advisor'))
const Forecast = lazy(() => import('./pages/Forecast'))
const SafetyAudit = lazy(() => import('./pages/SafetyAudit'))
const Revisions = lazy(() => import('./pages/Revisions'))
const Ask = lazy(() => import('./pages/Ask'))
const Land = lazy(() => import('./pages/Land'))
const Warehouse = lazy(() => import('./pages/Warehouse'))
const Workload = lazy(() => import('./pages/Workload'))
const RulePacks = lazy(() => import('./pages/RulePacks'))
const Insights = lazy(() => import('./pages/Insights'))
const Carbon = lazy(() => import('./pages/Carbon'))
const Consultants = lazy(() => import('./pages/Consultants'))
const Brief = lazy(() => import('./pages/Brief'))
const Submission = lazy(() => import('./pages/Submission'))
const Story = lazy(() => import('./pages/Story'))
import { RouteError } from './components/RouteError'

const S = (C: React.ComponentType) => <Suspense fallback={<PageSkeleton />}><C /></Suspense>

const router = createBrowserRouter([{ element: <PitchRoot />, children: [
  { path: '/', element: <Suspense fallback={<div className="h-full bg-night" />}><Landing /></Suspense>, errorElement: <RouteError /> },
  { element: <Shell />, errorElement: <RouteError />, children: [
    { path: 'app', element: S(Dashboard) },
    { path: 'twins', element: S(Twins) },
    { path: 'twins/:kind', element: S(Twins) },
    { path: 'features', element: S(Features) },
    { path: 'design-lab', element: S(DesignLab) },
    { path: 'intake', element: S(Intake) },
    { path: 'consistency', element: S(Consistency) },
    { path: 'compliance', element: S(Compliance) },
    { path: 'sld', element: S(StraightLine) },
    { path: 'tor', element: S(TorPage) },
    { path: 'theatre', element: S(Theatre) },
    { path: 'clearances', element: S(Clearances) },
    { path: 'chainage', element: S(ChainageEquation) },
    { path: 'structures', element: S(Structures) },
    { path: 'review', element: S(Review) },
    { path: 'review/:step', element: S(Review) },
    // earlier deep links land on the matching review step with its full analysis open
    { path: 'documents', element: <Navigate to="/review/extract?full=1" replace /> },
    { path: 'technical', element: <Navigate to="/review/technical?full=1" replace /> },
    { path: 'schedules', element: <Navigate to="/review/schedules?full=1" replace /> },
    { path: 'completeness', element: <Navigate to="/review/completeness?full=1" replace /> },
    { path: 'cost', element: <Navigate to="/review/cost?full=1" replace /> },
    { path: 'coverage', element: S(Coverage) },
    { path: 'drawings', element: S(Drawings) },
    { path: 'observations', element: S(Observations) },
    { path: 'codes', element: S(Codes) },
    { path: 'submission', element: S(Submission) },
    { path: 'accuracy', element: S(Accuracy) },
    { path: 'data', element: S(DataSources) },
    { path: 'overlay', element: S(Overlay) },
    { path: 'graph', element: S(Graph) },
    { path: 'exchange', element: S(Exchange) },
    { path: 'agents', element: S(Agents) },
    { path: 'progress', element: S(Progress) },
    { path: 'corridors', element: S(Corridors) },
    { path: 'safety', element: S(SafetyAudit) },
    { path: 'ask', element: S(Ask) },
    { path: 'land', element: S(Land) },
    { path: 'workload', element: S(Workload) },
    { path: 'warehouse', element: S(Warehouse) },
    { path: 'rulepacks', element: S(RulePacks) },
    { path: 'insights', element: S(Insights) },
    { path: 'carbon', element: S(Carbon) },
    { path: 'consultants', element: S(Consultants) },
    { path: 'revisions', element: S(Revisions) },
    { path: 'brief', element: S(Brief) },
    { path: 'reports', element: S(Reports) },
    { path: 'part/:cid/:pid', element: S(Part) },
    { path: 'advisor', element: S(Advisor) },
    { path: 'forecast', element: S(Forecast) },
    { path: 'story/:obs', element: S(Story) },
    { path: '*', element: <RouteError notFound /> },
  ] },
]}])

createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>)
