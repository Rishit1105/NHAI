import { Link, useRouteError } from 'react-router-dom'

/** Plain-language fallback for a bad link or a crash inside a page. */
export function RouteError({ notFound = false }: { notFound?: boolean }) {
  const err = useRouteError() as { status?: number; statusText?: string; message?: string } | undefined
  const missing = notFound || err?.status === 404
  return (
    <div className="mx-auto max-w-[640px] px-6 py-20">
      <h1 className="text-[20px] font-semibold text-ink">{missing ? 'This page does not exist' : 'Something went wrong on this page'}</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-3">{missing ? 'The link may be out of date. Every part of the corridor can be opened from the Live site.' : (err?.message ?? err?.statusText ?? 'An unexpected error stopped this view.')}</p>
      <div className="mt-5 flex gap-2"><Link to="/progress" className="btn btn-primary">Open Live site</Link><Link to="/app" className="btn">Overview</Link></div>
    </div>
  )
}
