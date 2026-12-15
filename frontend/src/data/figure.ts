// The shape of one figure as the data supplier sends it, and the single rule for what a reader may see of it.
// States and display classes follow the supplier's product notes: every number carries both.

export type FigureState = 'current' | 'stale' | 'missing' | 'zero' | 'quarantined' | 'not_licensed'
export type DisplayClass = 'free' | 'with_credit' | 'derived_only' | 'never_show'

export interface Figure {
  /** The raw value. Never shown when the display class is derived_only or never_show. */
  value: number | string | null
  unit?: string
  state: FigureState
  displayClass: DisplayClass
  /** The credit line the licence asks for, for example "UN Comtrade". */
  attribution?: string
  /** ISO date the figure describes. */
  asOf?: string | null
  /** What may be shown in place of the raw value when the class is derived_only (for example tonnes of tungsten worked out from trade values). */
  derived?: number | string | null
}

export const STATE_LABEL: Record<FigureState, string> = {
  current: 'Current', stale: 'Stale', missing: 'Not reported', zero: 'Reported as zero', quarantined: 'Held for review', not_licensed: 'Not licensed',
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral'

export interface Shown {
  /** The text to show in place of the number. */
  text: string
  /** True when `text` is a number and not a stand-in sentence. */
  hasValue: boolean
  /** A state badge to show next to the text, or null when the figure is current and free to show. */
  badge: { label: string; tone: Tone } | null
  /** The credit line, or null when none is required. */
  credit: string | null
  /** Why the raw value is not shown, for a tooltip; null when it is shown. */
  reason: string | null
}

const num = (v: number | string, unit?: string, fmt?: (n: number) => string) => {
  const t = typeof v === 'number' ? (fmt ? fmt(v) : v.toLocaleString('en-GB')) : v
  return unit ? `${t} ${unit}` : t
}

// One place decides what a reader sees. Order matters: licence first, then state, then the value.
export function showFigure(f: Figure, fmt?: (n: number) => string): Shown {
  const credit = f.attribution && (f.displayClass === 'with_credit' || f.displayClass === 'derived_only') ? `Source: ${f.attribution}` : null
  const none = (text: string, badge: Shown['badge'], reason: string | null): Shown => ({ text, hasValue: false, badge, credit, reason })

  if (f.displayClass === 'never_show') return none('Not shown', { label: 'Licence', tone: 'neutral' }, 'The licence does not allow this figure to be displayed.')
  if (f.state === 'not_licensed') return none('Not licensed', { label: 'Not licensed', tone: 'neutral' }, 'This figure is not part of the licence held.')
  if (f.state === 'quarantined') return none('Held for review', { label: 'Held for review', tone: 'warn' }, 'The figure failed a check and is held until a person reviews it.')
  // a missing figure is never a zero: "not reported" is its own state
  if (f.state === 'missing' || (f.value == null && f.derived == null)) return none('not reported', { label: 'Not reported', tone: 'neutral' }, null)

  const stale = f.state === 'stale' ? { label: 'Stale', tone: 'warn' as const } : null
  if (f.displayClass === 'derived_only') {
    if (f.derived == null) return none('Derived figure not available', stale, 'Only the derived figure may be shown, and none has been calculated.')
    return { text: num(f.derived, f.unit, fmt), hasValue: true, badge: stale, credit, reason: 'Derived from licensed data; the underlying values are not shown.' }
  }
  const zero = f.state === 'zero' ? { label: 'Reported as zero', tone: 'neutral' as const } : null
  return { text: num(f.value as number | string, f.unit, fmt), hasValue: true, badge: stale ?? zero, credit, reason: null }
}
