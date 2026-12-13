import { T } from './Common'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { LogOut } from 'lucide-react'
import { Mark } from './Shell'

interface User { name: string | null; role: 'viewer' | 'officer' | 'admin'; open: boolean }
interface Me { enabled: boolean; user: User | null }

export const useAuth = create<{ me: Me | null; load: () => Promise<void> }>(set => ({
  me: null,
  load: async () => { try { set({ me: await fetch('/api/auth/me').then(r => r.json()) }) } catch { set({ me: { enabled: false, user: null } }) } },
}))

// a call refused for want of a session sends the app back to the sign-in screen
if (typeof window !== 'undefined' && !(window as any).__pramaanAuth) {
  (window as any).__pramaanAuth = true
  const f = window.fetch.bind(window)
  window.fetch = async (...a: Parameters<typeof fetch>) => {
    const r = await f(...a)
    const url = typeof a[0] === 'string' ? a[0] : a[0] instanceof URL ? a[0].href : a[0].url
    if (r.status === 401 && url.includes('/api/') && !url.includes('/api/auth/')) useAuth.getState().load()
    return r
  }
}

export const can = (u: User | null | undefined, role: User['role']) => !!u && ['viewer', 'officer', 'admin'].indexOf(u.role) >= ['viewer', 'officer', 'admin'].indexOf(role)

export function SignIn() {
  const load = useAuth(s => s.load)
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sso, setSso] = useState<{ enabled: boolean; issuer: string | null } | null>(null)
  useEffect(() => { fetch('/api/auth/oidc').then(r => r.json()).then(setSso).catch(() => {}) }, [])
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, password: pw }) })
    setBusy(false); setPw('')
    if (r.ok) load(); else setErr((await r.json().catch(() => ({}))).detail ?? 'Sign-in failed.')
  }
  return (
    <main className="grid min-h-full place-items-center bg-paper px-5">
      <form onSubmit={go} className="w-full max-w-[380px]">
        <div className="flex items-center gap-2.5"><Mark /><span className="text-[15px] font-bold tracking-[0.08em] text-ink">PRAMAAN</span></div>
        <h1 className="mt-8 text-[34px] font-semibold leading-none tracking-[-0.04em] text-ink"><T>Sign in</T></h1>
        <p className="mt-2 text-[14px] text-ink-2">Users are kept on this machine. Ask the administrator for an account.</p>
        <label className="mt-6 block text-[13px] font-medium text-ink">Name<input className="field mt-1 w-full" autoComplete="username" value={name} onChange={e => setName(e.target.value)} required autoFocus /></label>
        <label className="mt-3 block text-[13px] font-medium text-ink">Password<input className="field mt-1 w-full" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} required /></label>
        {err && <p role="alert" className="mt-3 border-l-2 border-crit pl-3 text-[13px] text-crit">{err}</p>}
        <button className="btn btn-primary mt-5 w-full justify-center" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {sso?.enabled && <a href="/api/auth/oidc/login" className="btn mt-3 w-full justify-center no-underline">Sign in with your office account</a>}
        {sso?.enabled && <p className="mt-2 text-[12px] text-ink-3">Signs you in through {sso.issuer}. Only your name and role come back to PRAMAAN.</p>}
      </form>
    </main>
  )
}

export function UserBadge({ slim }: { slim: boolean }) {
  const { me, load } = useAuth()
  const u = me?.user
  if (!me?.enabled || !u?.name) return null
  const out = async () => { await fetch('/api/auth/logout', { method: 'POST' }); load() }
  return (
    <div className={`flex items-center gap-2 border-t border-white/10 px-4 py-2 text-[12px] text-[#c9ceca] ${slim ? 'justify-center' : ''}`}>
      {!slim && <span className="min-w-0 flex-1 truncate"><b className="font-semibold text-white">{u.name}</b> · {u.role}</span>}
      <button onClick={out} aria-label="Sign out" title="Sign out" className="text-[#a3a9a6] hover:text-white"><LogOut size={15} /></button>
    </div>
  )
}

export function useAuthLoad() {
  const load = useAuth(s => s.load)
  useEffect(() => { load() }, [load])
}
