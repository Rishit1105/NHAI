import { T } from './Common'
import { useEffect, useRef, useState } from 'react'
import { Mic as MicIcon, Square } from 'lucide-react'
import { toast } from './Toasts'

/** record a spoken question and turn it into text on this machine (Whisper base, local) */
export function Mic({ onText, lang }: { onText: (t: string) => void; lang?: 'en' | 'hi' }) {
  const [ok, setOk] = useState(false)
  const [state, setState] = useState<'idle' | 'rec' | 'busy'>('idle')
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<number>(0)
  useEffect(() => { fetch('/api/voice').then(r => r.json()).then(x => setOk(!!x.available)).catch(() => setOk(false)) }, [])
  useEffect(() => () => { clearTimeout(timer.current); rec.current?.stream.getTracks().forEach(t => t.stop()) }, [])
  if (!ok || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null

  const send = async (blob: Blob) => {
    setState('busy')
    const f = new FormData(); f.append('file', blob, 'question.webm'); if (lang) f.append('lang', lang)
    try {
      const r = await fetch('/api/voice', { method: 'POST', body: f })
      const x = await r.json()
      if (!r.ok) throw new Error(x.detail)
      if (!x.text) toast('Nothing was heard. Try again, closer to the microphone.', { tone: 'bad' })
      else onText(x.text)
    } catch (e) { toast((e as Error).message || 'The recording could not be turned into text.', { tone: 'bad' }) }
    setState('idle')
  }
  const start = async () => {
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { toast('The microphone is blocked for this page.', { tone: 'bad' }); return }
    const m = new MediaRecorder(stream), parts: Blob[] = []
    m.ondataavailable = e => parts.push(e.data)
    m.onstop = () => { stream.getTracks().forEach(t => t.stop()); send(new Blob(parts, { type: m.mimeType })) }
    m.start(); rec.current = m; setState('rec')
    timer.current = window.setTimeout(() => m.state === 'recording' && m.stop(), 30_000)
  }
  const stop = () => { clearTimeout(timer.current); if (rec.current?.state === 'recording') rec.current.stop() }
  return (
    <button type="button" className={`btn !h-12 !px-3.5 ${state === 'rec' ? '!border-[#b42318] !text-[#b42318]' : ''}`} disabled={state === 'busy'} onClick={state === 'rec' ? stop : start}
      aria-label={state === 'rec' ? 'Stop recording' : 'Ask by voice'} title="Speak the question. It is turned into text on this machine; no audio leaves it.">
      {state === 'rec' ? <><Square size={15} /><span className="text-[12.5px]"><T>Stop</T></span></> : state === 'busy' ? <span className="text-[12.5px]">Listening…</span> : <MicIcon size={18} />}
    </button>
  )
}
