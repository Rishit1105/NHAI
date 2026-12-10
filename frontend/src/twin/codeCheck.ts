export interface CodeItem { kind: 'radius' | 'grade' | 'crest' | 'envelope'; from: number; to: number; at?: number; status: 'pass' | 'near' | 'fail' | 'unknown'
  label: string; detail: string; need: number | number[]; value: number | (number | null)[] | null; hand?: string | null; ssd?: number; type?: string; id?: string }
export interface CodeData { items: CodeItem[]; count: Record<string, Record<string, number>>; codes: Record<string, { code: string; clause: string; title: string }>; eye: number; object: number }

export const CODE_COL = { pass: '#2fbf71', near: '#f2b705', fail: '#ff3b2f', unknown: '#a39b8f' }
