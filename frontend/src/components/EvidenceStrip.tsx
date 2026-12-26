import { CHECK_LABEL, datasetRow, shortChecksum, SOURCE_STATE_LABEL } from '../data/credibl/versions'
import { stateWords } from '../data/wording'

// One line under a screen: the dataset versions its figures rest on. The labels that matter (a check that has not run, a stale source) stay visible;
// the checksum, publication date and source states are in Details. The full text goes into the pack and the CSV (data/credibl/versions.ts evidenceText).
export function EvidenceStrip({ products }: { products: string[] }) {
  const rows = products.map((id) => datasetRow(id)).filter((r): r is NonNullable<typeof r> => r != null)
  return (
    <div className="evidence-strip muted small" data-testid="evidence-strip">
      <strong>Data versions:</strong>{' '}
      {rows.map((r, i) => (
        <span key={r.product}>{i > 0 && ' · '}{r.product} {r.dataset ?? stateWords(r.product).toLowerCase()}{r.checks && <> · <span className={`badge ${r.checks.status === 'ok' ? 'b-ok' : 'b-neutral'}`}>{CHECK_LABEL[r.checks.status]}</span></>}{r.sources.some((s) => s.stale) && <> <span className="badge b-warn">Stale</span></>}</span>
      ))}
      <details className="figure-details" style={{ display: 'inline-block', marginLeft: 8 }}>
        <summary>Details</summary>
        <span className="figure-details-body" style={{ maxWidth: 'none' }}>
          {rows.map((r) => [r.product, r.dataset ?? stateWords(r.product).toLowerCase(), r.publishedOn ? `published ${r.publishedOn}` : null, r.checksum ? `checksum ${r.checksum}` : null, r.checks ? `checks ${CHECK_LABEL[r.checks.status].toLowerCase()}, ${r.checks.lastChecked ? `last checked ${r.checks.lastChecked}` : 'never run'}, ${r.checks.findings} findings` : null, r.sources.length ? `sources ${r.sources.map((s) => `${s.id} ${SOURCE_STATE_LABEL[s.state] ?? s.state}${s.release ? ` ${s.release}` : ''}`).join(', ')}` : null].filter(Boolean).join(', ')).join('; ')}
          {rows.some((r) => r.checksum) && ` (short form ${shortChecksum(rows.find((r) => r.checksum)!.checksum)})`}
        </span>
      </details>
    </div>
  )
}
