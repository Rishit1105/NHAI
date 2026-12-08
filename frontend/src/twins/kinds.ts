import { CloudRainWind, Landmark, Layers, ShieldAlert, Timer, type LucideIcon } from 'lucide-react'

export interface TwinKind { key: 'bridge' | 'pavement' | 'flood' | 'safety' | 'time'; name: string; ask: string; about: string; source: string; icon: LucideIcon }
export const TWINS: TwinKind[] = [
  { key: 'bridge', name: 'Bridge twin', ask: 'Does the drawing match the schedule?', about: 'Take any bridge, flyover or underpass apart, and compare its drawing with Schedule B.', source: 'Schedule B and GAD drawings', icon: Landmark },
  { key: 'pavement', name: 'Pavement twin', ask: 'How long will this road last?', about: 'See the crust layer by layer, then age it 20 years under its design traffic.', source: 'DPR pavement table; estimated roughness', icon: Layers },
  { key: 'flood', name: 'Flood twin', ask: 'Where would water reach the road?', about: 'Raise the water over real terrain, and find low points with no culvert nearby.', source: 'Design levels and terrain elevation', icon: CloudRainWind },
  { key: 'safety', name: 'Safety twin', ask: 'Which curves are too fast?', about: 'Set a driving speed and see which curves ask too much of the tyres.', source: 'Curve report', icon: ShieldAlert },
  { key: 'time', name: '4D construction twin', ask: 'What will be built, and when?', about: 'Drag through the whole programme and watch the corridor rise.', source: 'Simulated construction feed', icon: Timer },
]
