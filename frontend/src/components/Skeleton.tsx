export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[1680px] px-6 py-6" role="status" aria-label="Loading">
      <div className="skeleton h-7 w-64" />
      <div className="skeleton mt-3 h-4 w-[420px] max-w-full" />
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton h-24" />)}</div>
      <div className="skeleton mt-4 h-[380px]" />
    </div>
  )
}
