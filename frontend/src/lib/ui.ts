import { create } from 'zustand'

type Theme = 'light' | 'dark'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private window */ } }

/** what the shell remembers: theme, folded sidebar, whether the palette is open */
export const useUi = create<{
  theme: Theme; folded: boolean; palette: boolean; tour: number | null
  setTheme: (t: Theme) => void; fold: () => void; setPalette: (v: boolean) => void; setTour: (v: number | null) => void
}>(set => ({
  theme: (read('pramaan.theme') as Theme) || 'light',
  folded: read('pramaan.folded') === '1',
  palette: false,
  tour: null,
  setTour: tour => set({ tour }),
  setTheme: theme => { write('pramaan.theme', theme); set({ theme }) },
  fold: () => set(s => { write('pramaan.folded', s.folded ? '0' : '1'); return { folded: !s.folded } }),
  setPalette: palette => set({ palette }),
}))
