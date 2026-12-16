import { toFigure } from '../data/credibl/adapt'
import { type CFigure, missingText } from '../data/credibl/envelope'
import { showFigure, type DisplayClass } from '../data/figure'

// One supplier figure with everything the reader needs to judge it: the value (or why there is none), what kind of figure it is, and the source,
// licence, display class and as-of date. Confidence is null until a scale is agreed, and is then shown as "Not scaled": never a number or a colour.
// The raw value is never shown for a derived_only or never_show figure; the same rule (data/figure.ts) decides it everywhere.
export const DISPLAY_CLASS_LABEL: Record<DisplayClass, string> = {
  free: 'Free to show', with_credit: 'Show with credit', derived_only: 'Derived only: no raw value', never_show: 'Never show',
}
export const METHOD_LABEL: Record<string, string> = { reported: 'Reported', estimated: 'Estimated by the source', derived: 'Derived by the data supplier', backfilled: 'Rebuilt from the edition of the time' }
export const LICENCE_LABEL: Record<string, string> = {
  public_domain: 'Public domain', un_comtrade: 'UN Comtrade terms', cc_by_4_0: 'CC BY 4.0', ogl_3_0: 'OGL v3.0', cc0: 'CC0', company_disclosure: 'Company disclosure',
  credibl: 'Supplier licence', to_be_confirmed: 'Licence to be confirmed', benchmark_licence: 'Benchmark licence',
}
const humanise = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }

/** What the confidence field shows: the scale is not agreed, so null reads "Not scaled" (a registry's own text is shown as the word, with no colour). */
export const confidenceText = (c: CFigure['confidence']) => (c == null ? 'Not scaled' : humanise(c))

export function FigureLine({ f, format, compact = false, label }: { f: CFigure; format?: (n: number) => string; compact?: boolean; label?: string }) {
  const fig = toFigure(f)
  const shown = showFigure(fig, format)
  const s = f.source
  const missing = f.value == null
  const parts = [
    f.method ? METHOD_LABEL[f.method] ?? humanise(f.method) : null,
    s ? s.name : null,
    s ? LICENCE_LABEL[s.licence] ?? humanise(s.licence) : null,
    s ? DISPLAY_CLASS_LABEL[s.display] : null,
    s?.as_of ? `as of ${s.as_of}` : null,
  ].filter(Boolean)
  return (
    <span className="figure-line" data-testid={label ? `figure-${label}` : undefined}>
      {shown.hasValue
        ? <strong>{shown.text}</strong>
        : <span className="muted">{missing ? missingText(f.missing_reason) : shown.text}</span>}
      {shown.badge && <> <span className={`badge ${shown.badge.tone === 'warn' ? 'b-warn' : 'b-neutral'}`}>{shown.badge.label}</span></>}
      <span className={`muted small figure-meta${compact ? ' compact' : ''}`} style={{ display: 'block' }}>
        {parts.join(' · ')}{parts.length ? ' · ' : ''}Confidence: {confidenceText(f.confidence)}
        {shown.credit && <> · {shown.credit}</>}
        {f.formula && <> · Formula {f.formula} ({f.formula_version})</>}
      </span>
    </span>
  )
}
