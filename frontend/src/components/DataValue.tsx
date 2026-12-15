import type { Figure, Tone } from '../data/figure'
import { showFigure } from '../data/figure'

const TONE: Record<Tone, string> = { ok: 'b-ok', warn: 'b-warn', bad: 'b-bad', neutral: 'b-neutral' }

// Shows one figure with its state and credit line. Use it for any number that comes from the data supplier.
// A missing figure reads "not reported", never 0; a derived_only figure never shows its raw value.
export function DataValue({ figure, format, asOf = false }: { figure: Figure; format?: (n: number) => string; asOf?: boolean }) {
  const s = showFigure(figure, format)
  return (
    <span className="data-value" title={s.reason ?? undefined}>
      {s.hasValue ? <strong>{s.text}</strong> : <span className="muted">{s.text}</span>}
      {s.badge && s.badge.label.toLowerCase() !== s.text.toLowerCase() && <> <span className={`badge ${TONE[s.badge.tone]}`}>{s.badge.label}</span></>}
      {asOf && figure.asOf && <span className="muted small"> as of {figure.asOf}</span>}
      {s.credit && <span className="muted small credit-line" style={{ display: 'block' }}>{s.credit}</span>}
    </span>
  )
}
