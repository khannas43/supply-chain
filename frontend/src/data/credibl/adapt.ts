// A supplier figure becomes the app's Figure, so one rule (data/figure.ts showFigure) decides what a reader may see.
import { type Figure, type FigureState } from '../figure'
import type { CFigure } from './envelope'

const UNIT: Record<string, string> = { t_w: 't W', t_wo3: 't WO₃', t_product: 't', years: 'years', ratio: '', mtu_wo3: 'mtu WO₃', hhi_points: 'HHI points' }
export const unitText = (u?: string) => (u == null ? '' : u in UNIT ? UNIT[u] : u.replace(/_/g, ' '))

// a whole number gets thousands separators; a decimal keeps the text it came in, so its stated scale ("0.790", "0.000") is not lost
const readable = (v: string | null): string | number | null => {
  if (v == null) return null
  if (/^-?\d{1,15}$/.test(v)) return Number(v)
  const m = /^(-?)(\d{4,15})\.(\d+)$/.exec(v)
  return m ? `${m[1]}${Number(m[2]).toLocaleString('en-GB')}.${m[3]}` : v
}

export function toFigure(c: CFigure): Figure {
  const display = c.source?.display ?? 'with_credit'
  const missing = c.value == null
  // a real zero is the text "0" with method reported; a missing figure is null and never zero
  const state: FigureState = missing ? 'missing' : c.stale ? 'stale' : c.value === '0' && c.method === 'reported' ? 'zero' : 'current'
  const unit = c.currency ? `${c.currency}${c.per ? ` per ${unitText(c.per) || c.per}` : ''}` : unitText(c.unit)
  const base = { unit: unit || undefined, state, displayClass: display, attribution: c.source?.attribution?.replace(/^Source:\s*/i, '') || undefined, asOf: c.source?.as_of ?? null }
  // derived_only: the figure is already the supplier's own working, so it is the derived value; there is no raw value to show
  return display === 'derived_only' ? { ...base, value: null, derived: readable(c.value) } : { ...base, value: readable(c.value) }
}
