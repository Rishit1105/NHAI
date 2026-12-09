import { useEffect, useState } from 'react'
import { LockKeyhole, LockKeyholeOpen } from 'lucide-react'
import { useT } from '@/lib/i18n'

interface P { offline: boolean; sealed: boolean; checks: { name: string; ok: boolean; detail: string }[] }
/** says the data stays here only when the server reports that it is enforced */
export function PrivacyBadge({ slim }: { slim: boolean }) {
  const [p, set] = useState<P | null>(null)
  const t = useT()
  useEffect(() => {
    const load = () => fetch('/api/privacy').then(r => (r.ok ? r.json() : Promise.reject())).then(set).catch(() => set(null))
    load(); const t = window.setInterval(load, 30000); return () => window.clearInterval(t)
  }, [])
  if (!p) return null
  const Icon = p.sealed ? LockKeyhole : LockKeyholeOpen
  const text = t(p.sealed ? 'Data never leaves this machine' : 'Offline lock is off')
  return (
    <div role="status" aria-label={text} title={[text, ...p.checks.map(c => `${c.name}: ${c.detail}`)].join('\n')} className={`flex min-h-11 items-center gap-2 border-t border-white/10 px-4 py-2 text-[12px] leading-tight ${slim ? 'justify-center' : ''} ${p.sealed ? 'text-[#8fd3b6]' : 'text-[#a3a9a6]'}`}>
      <Icon size={16} className="shrink-0" />{!slim && text}
    </div>
  )
}
