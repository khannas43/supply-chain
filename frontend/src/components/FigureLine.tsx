import { toFigure } from '../data/credibl/adapt'
import { type CFigure, missingText } from '../data/credibl/envelope'
import { showFigure, type DisplayClass } from '../data/figure'

// One supplier figure. The line under the value is short: the source and its as-of date, then the state labels that must always be visible
// (Derived only, Not scaled, Stale, Reported as zero, Not reported). Everything else a reader may want to judge it by sits in "Details", a native
// <details> element, so it opens with the keyboard: method, licence, display class, confidence, formula, release and credit.
// The raw value is never shown for a derived_only or never_show figure; the same rule (data/figure.ts) decides it everywhere.
export const DISPLAY_CLASS_LABEL: Record<DisplayClass, string> = {
  free: 'Free to show', with_credit: 'Show with credit', derived_only: 'Derived only: no raw value', never_show: 'Never show',
}
export const METHOD_LABEL: Record<string, string> = { reported: 'Reported', estimated: 'Estimated by the source', derived: 'Derived by the data supplier', backfilled: 'Rebuilt from the edition of the time' }
export const LICENCE_LABEL: Record<string, string> = {
  public_domain: 'Public domain', un_comtrade: 'UN Comtrade terms', cc_by_4_0: 'CC BY 4.0', ogl_3_0: 'OGL v3.0', cc0: 'CC0', company_disclosure: 'Company disclosure',
  credibl: 'Supplier licence', to_be_confirmed: 'Licence to be confirmed', benchmark_licence: 'Benchmark licence',
}
/** The supplier's value is printed in Details unless the licence says never show it. (A derived_only figure's value is already the supplier's derived figure; the raw source data is not in the answer.) */
const rawAllowed = (f: CFigure) => f.source?.display !== 'never_show'
const humanise = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }

/** What the confidence field shows: the scale is not agreed, so null reads "Not scaled" (a registry's own text is shown as the word, with no colour). */
export const confidenceText = (c: CFigure['confidence']) => (c == null ? 'Not scaled' : humanise(c))

/** The full text of everything Details holds, as one string: for the evidence strip, the pack and the CSV, which keep it in full. */
export function figureDetailsText(f: CFigure): string {
  const s = f.source
  return [
    f.method ? `Method: ${METHOD_LABEL[f.method] ?? humanise(f.method)}` : null,
    s ? `Source: ${s.name}${s.release ? ` (${s.release})` : ''}` : null,
    s ? `Licence: ${s.licence == null || s.licence === 'Licence not stated' ? 'Licence not stated' : (LICENCE_LABEL[s.licence] ?? humanise(s.licence))}` : null,
    s ? `Display class: ${DISPLAY_CLASS_LABEL[s.display]}` : null,
    s?.as_of ? `As of: ${s.as_of}` : null,
    `Confidence: ${confidenceText(f.confidence)}`,
    f.formula ? `Formula: ${f.formula} (${f.formula_version})` : null,
    s?.attribution ? `Credit: ${s.attribution}` : null,
    f.value != null && rawAllowed(f) ? `Supplier value: ${f.value}${f.unit ? ` ${f.unit}` : ''}` : f.value != null ? 'Supplier value: not shown (licence)' : f.missing_reason ? `Missing: ${missingText(f.missing_reason)}` : null,
  ].filter(Boolean).join(' · ')
}

export function FigureLine({ f, format, label }: { f: CFigure; format?: (n: number) => string; label?: string; compact?: boolean }) {
  const fig = toFigure(f)
  const shown = showFigure(fig, format)
  const s = f.source
  const missing = f.value == null
  const derivedOnly = s?.display === 'derived_only'
  // the labels that stay visible without opening Details
  const labels = [derivedOnly ? 'Derived only' : null, f.confidence == null ? 'Not scaled' : null].filter(Boolean) as string[]
  const line = [s?.name, s?.as_of ? `as of ${s.as_of}` : null].filter(Boolean)
  const details: [string, string][] = [
    ['Method', f.method ? METHOD_LABEL[f.method] ?? humanise(f.method) : 'None given'],
    ['Licence', s ? (s.licence == null || s.licence === 'Licence not stated' ? 'Licence not stated' : (LICENCE_LABEL[s.licence] ?? humanise(s.licence))) : 'Not given'],
    ['Display class', s ? DISPLAY_CLASS_LABEL[s.display] : 'Not given'],
    ['Confidence', confidenceText(f.confidence)],
    ...(f.formula ? [['Formula', `${f.formula} (${f.formula_version})`] as [string, string]] : []),
    ...(s?.release ? [['Release', s.release] as [string, string]] : []),
    ...(f.value != null ? [['Supplier value', rawAllowed(f) ? `${f.value}${f.unit ? ` ${f.unit}` : ''}` : 'Not shown (licence)'] as [string, string]] : []),
    ...(s?.attribution ? [['Credit', s.attribution] as [string, string]] : []),
  ]
  return (
    <span className="figure-line" data-testid={label ? `figure-${label}` : undefined}>
      {shown.hasValue
        ? <strong>{shown.text}</strong>
        : <span className="muted">{missing && s?.display !== 'never_show' ? missingText(f.missing_reason) : shown.text}</span>}
      {shown.badge && <> <span className={`badge ${shown.badge.tone === 'warn' ? 'b-warn' : 'b-neutral'}`}>{shown.badge.label}</span></>}
      <span className="muted small figure-meta" style={{ display: 'block' }}>{[...line, ...labels].join(' · ')}</span>
      <details className="figure-details">
        <summary>Details</summary>
        <span className="muted small figure-details-body">{details.map(([k, v]) => `${k}: ${v}`).join(' · ')}</span>
      </details>
    </span>
  )
}
