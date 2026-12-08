import { create } from 'zustand'
import { useEffect } from 'react'
import { api, getDprCid, setDprCid, setDprUpload, wsUrl, type Corridor, type Geometry, type ReviewData, type Review, type TwinModel, type TwinState } from './api'

interface S {
  corridorId: string
  /** an uploaded package under review in place of the corridor's DPR */
  uploadId: string | null
  openUpload: (id: string | null) => void
  corridors: Corridor[]
  review: ReviewData | null
  reviewError: string | null
  selectedObs: string | null
  focus: Record<string, number>
  live: Record<string, TwinState>
  geo: Record<string, Geometry>
  model: Record<string, TwinModel>
  setCorridor: (id: string) => void
  setFocus: (id: string, ch: number) => void
  selectObs: (id: string | null) => void
  loadReview: () => Promise<void>
  applyReview: (r: Review) => void
  loadCorridors: () => Promise<void>
  loadTwin: (id: string) => Promise<void>
}

export const useStore = create<S>((set, get) => ({
  corridorId: getDprCid(),
  uploadId: null,
  openUpload: id => set(s => { if (!id) setDprCid(s.corridorId); else setDprUpload(id); return { uploadId: id, review: null, reviewError: null, selectedObs: null } }),
  corridors: [],
  review: null,
  reviewError: null,
  selectedObs: null,
  focus: {},
  live: {},
  geo: {},
  model: {},
  setCorridor: id => set(s => {
    if (s.corridorId === id && !s.uploadId) return {}
    setDprCid(id)
    return { corridorId: id, uploadId: null, review: null, reviewError: null, selectedObs: null }
  }),
  setFocus: (id, ch) => set(s => ({ focus: { ...s.focus, [id]: ch } })),
  selectObs: id => set({ selectedObs: id }),
  loadReview: async () => {
    const { uploadId, corridorId } = get()
    const cid = uploadId ?? corridorId
    if (uploadId) setDprUpload(uploadId); else setDprCid(corridorId)
    try {
      const review = await api.review(cid)
      if ((get().uploadId ?? get().corridorId) === cid) set({ review, reviewError: null })
    } catch (e) { if ((get().uploadId ?? get().corridorId) === cid) set({ reviewError: String(e) }) }
  },
  applyReview: r => set(s => {
    if (!s.review) return {}
    const observations = s.review.observations.map(o => o.id === r.obs_id
      ? { ...o, review: r, status: r.status, severity_final: (r.severity as any) || o.severity } : o)
    return { review: { ...s.review, observations } }
  }),
  loadCorridors: async () => {
    try {
      const corridors = await api.corridors()
      // a checkout without the sample DPR has no NH-753B: fall back to the first corridor it does have
      set({ corridors })
      const st = get()
      if (corridors.length && !corridors.some(c => c.id === st.corridorId)) st.setCorridor(corridors[0].id)
    } catch { /* retried by poll */ }
  },
  loadTwin: async id => {
    const s = get()
    const jobs: Promise<void>[] = []
    if (!s.geo[id]) jobs.push(api.geometry(id).then(g => set(x => ({ geo: { ...x.geo, [id]: g } }))))
    if (!s.model[id]) jobs.push(api.model(id).then(m => set(x => ({ model: { ...x.model, [id]: m } }))))
    await Promise.all(jobs)
  },
}))

/** Live AI-MC-style feed for one corridor over WebSocket; tells the server which chainage the camera is looking at. */
export function useLiveTwin(cid: string) {
  const near = useStore(s => s.focus[cid])
  useEffect(() => {
    let ws: WebSocket | null = null
    let dead = false
    let retry: number | undefined
    const open = () => {
      ws = new WebSocket(wsUrl(`/ws/twin/${cid}`))
      ws.onopen = () => { const n = useStore.getState().focus[cid]; if (n !== undefined) ws?.send(JSON.stringify({ near: n })) }
      ws.onmessage = ev => { const st = JSON.parse(ev.data) as TwinState; useStore.setState(s => ({ live: { ...s.live, [cid]: st } })) }
      ws.onclose = () => { if (!dead) retry = window.setTimeout(open, 1500) }
    }
    open()
    ;(window as any).__twinWs = (window as any).__twinWs ?? {}
    ;(window as any).__twinWs[cid] = () => ws
    return () => { dead = true; clearTimeout(retry); ws?.close() }
  }, [cid])
  useEffect(() => {
    const get = (window as any).__twinWs?.[cid]
    const ws: WebSocket | null = get?.()
    if (ws && ws.readyState === 1 && near !== undefined) ws.send(JSON.stringify({ near }))
  }, [cid, near])
}

export function usePortfolioPoll() {
  const load = useStore(s => s.loadCorridors)
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t) }, [load])
}
