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

/** The one reading of a figure's number outside FigureLine (tiles, charts, sums): a never_show figure has none, whatever its value. A derived_only figure's
 * value is already the supplier's derived figure, so it passes. Everything that needs a number goes through here, never through `.value`. */
export const shownValue = (c: CFigure): string | null => (c.source?.display === 'never_show' ? null : c.value)

/** A share or a relative change is read as a percentage ("0.299" is 29.9%); the supplier's own text stays in Details. */
export function percentText(v: string, signed = false): string | null {
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null
  const dec = (v.split('.')[1] ?? '').length
  const n = Number(v) * 100
  const t = n.toFixed(Math.max(1, dec - 2))
  return `${signed && n > 0 ? '+' : ''}${t}%`
}

export function toFigure(c: CFigure): Figure {
  const display = c.source?.display ?? 'with_credit'
  const missing = c.value == null
  // a real zero is the text "0" with method reported; a missing figure is null and never zero
  const state: FigureState = missing ? 'missing' : c.stale ? 'stale' : c.value === '0' && c.method === 'reported' ? 'zero' : 'current'
  const unit = c.currency ? `${c.currency}${c.per ? ` per ${unitText(c.per) || c.per}` : ''}` : unitText(c.unit)
  const pct = c.value != null && (c.unit === 'ratio' || c.unit === 'relative_change') ? percentText(c.value, c.unit === 'relative_change') : null
  const base = { unit: pct ? undefined : unit || undefined, state, displayClass: display, attribution: c.source?.attribution?.replace(/^Source:\s*/i, '') || undefined, asOf: c.source?.as_of ?? null }
  // derived_only: the figure is already the supplier's own working, so it is the derived value; there is no raw value to show
  return display === 'derived_only' ? { ...base, value: null, derived: pct ?? readable(c.value) } : { ...base, value: pct ?? readable(c.value) }
}
