export function fmtCh(m: number | null | undefined, dp = 0): string {
  if (m === null || m === undefined || Number.isNaN(m)) return '—'
  const km = Math.floor(m / 1000)
  const r = m - km * 1000
  const rs = dp ? r.toFixed(dp).padStart(4 + dp, '0') : String(Math.round(r)).padStart(3, '0')
  return `${km}+${rs === '1000' ? '000' : rs}`
}
export function fmtRange(a: number | null, b: number | null) {
  if (a === null) return '—'
  return b === null || b === a ? fmtCh(a) : `${fmtCh(a)} – ${fmtCh(b)}`
}
export const pct = (v: number, dp = 1) => `${(v * 100).toFixed(dp)}%`
export const int = (v: number) => Math.round(v).toLocaleString('en-IN')
export function crore(rupees: number, dp = 2) {
  return `₹${(rupees / 1e7).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })} Cr`
}
export function km(m: number, dp = 2) { return `${(m / 1000).toFixed(dp)} km` }
export function ago(ts: number) {
  const s = Math.max(0, Date.now() / 1000 - ts)
  if (s < 60) return `${Math.round(s)}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  return `${Math.round(s / 3600)}h ago`
}
