import { conversionWorking } from '../data/credibl/convert'
import { crediblBadge } from '../data/credibl/store'
import { assayPct, type AssayUsed } from '../prototype/data'

/** Shows the APT to WO3 conversion step by step, then the landed cost per tonne of WO3. REAL: the C-01 APT form. A cost the quote lacks gives no cost step. */
export function ConversionWorking({ volumeT, totalUsd, excluded = [], assay }: { volumeT: number; totalUsd: number | null; excluded?: string[]; assay?: AssayUsed | null }) {
  const w = conversionWorking(volumeT, totalUsd, assay && assay.source !== 'minimum' ? assay.fraction : undefined)
  const own = assay && assay.source !== 'minimum' ? assay : null
  return (
    <div className="muted small" data-testid="conversion-working" style={{ marginTop: 6 }}>
      <div><strong>Conversion working</strong> <span className="badge b-ok" title="The C-01 form record for APT">{crediblBadge('C-01')}</span></div>
      <div data-testid="conv-unit">{w.unitStep}</div>
      <div data-testid="conv-volume">{w.volumeStep}</div>
      <div data-testid="conv-cost">{w.costStep ?? 'No landed cost to convert, so no per-tonne figure is given'}{w.costStep && excluded.length > 0 && <> <span className="badge b-warn">Incomplete: excludes {excluded.join(' and ')}</span></>}</div>
      {own
        ? <div data-testid="conv-basis">Basis: {assayPct(own.fraction)} WO₃, the {own.label}. It replaces the {w.basis === 'spec minimum' ? 'minimum specification' : w.basis} ({w.source}) for this supplier.</div>
        : <div data-testid="conv-basis">Basis: {w.basis === 'spec minimum' ? 'minimum specification' : w.basis} ({w.source}). Content set by {w.factsBasis === 'ours' ? 'the data supplier' : w.factsBasis}. {w.dataset}.</div>}
      <div className="muted small" data-testid="conv-assay-help">Use the assay on your contract or certificate. 0.885 is the minimum specification, used only when you have no assay.</div>
    </div>
  )
}
