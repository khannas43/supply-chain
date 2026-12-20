import { Link } from 'react-router-dom'
import { FigureLine, confidenceText } from './FigureLine'
import { type Chain, type ChainParty, locationText, registryStats } from '../data/credibl/registry'
import { missingText } from '../data/credibl/envelope'
import { crediblBadge } from '../data/credibl/store'
import { shownValue } from '../data/credibl/adapt'
import { fmtDate } from '../prototype/data'

const NOT_REPORTED = <span className="muted">Not reported</span>

function PartyLine({ role, p }: { role: string; p: ChainParty | null }) {
  if (!p) return <li data-testid={`chain-${role}`}><strong>{role}:</strong> {NOT_REPORTED}</li>
  const sh = p.share
  return (
    <li data-testid={`chain-${role}`}>
      <strong>{role}:</strong> {p.name}
      {sh && <span className="muted small"> · share {shownValue(sh) != null ? `${(Number(shownValue(sh)) * 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%` : `not reported (${missingText(sh.missing_reason).toLowerCase()})`}</span>}
      <div className="muted small">
        {[p.evidence ? `${p.evidence.issuer}, ${p.evidence.title}${p.evidence.location ? `, ${p.evidence.location}` : ''}` : null, p.asOf ? `as of ${fmtDate(p.asOf)}` : 'no date', `Confidence: ${confidenceText(p.confidence)}`].filter(Boolean).join(' · ')}
        {p.note && <> · {p.note}</>}
      </div>
    </li>
  )
}

/** Owner > operator > site from a real C-05 record. Every null stays "Not reported", with the registry's reason where it gives one. */
export function OwnershipChain({ chain }: { chain: Chain }) {
  const st = registryStats()
  return (
    <section className="card" data-testid="ownership-chain">
      <header><h2>Ownership chain</h2><span className="badge b-ok" title="A C-05 registry record, matched on country and name">{crediblBadge('C-05')}</span></header>
      {!chain.detailStored && <p className="muted small">Site detail is not stored. The list row is shown; nothing is filled in from a bundled file.</p>}
      <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        {chain.owners.length > 1 ? chain.owners.map((o, i) => <PartyLine key={i} role={`Owner ${i + 1}`} p={o} />) : <PartyLine role="Owner" p={chain.owner} />}
        <PartyLine role="Operator" p={chain.operator} />
        <li data-testid="chain-Site"><strong>Site:</strong> {chain.site} ({chain.assetType}, {chain.country})</li>
      </ol>
      <dl className="kv" style={{ gridTemplateColumns: '160px 1fr', marginTop: 10 }}>
        <dt>Capacity</dt><dd data-testid="chain-capacity"><FigureLine f={chain.capacity} /></dd>
        <dt>Location</dt><dd data-testid="chain-location">{locationText(chain.location) ?? <span className="muted">Not reported ({missingText(chain.location.missing_reason).toLowerCase()})</span>}</dd>
        <dt>Mine life</dt><dd data-testid="chain-minelife">{chain.mineLife ? <FigureLine f={chain.mineLife} /> : <span className="muted">Not applicable to this asset type</span>}</dd>
        <dt>Registry record</dt><dd>{chain.completeness.status === 'complete' ? 'Complete' : `Partial, missing: ${chain.completeness.missing.map((m) => m.replace(/_/g, ' ')).join(', ') || 'none named'}`}</dd>
      </dl>
      <p className="muted small" style={{ marginBottom: 0 }} data-testid="registry-honesty">In the registry sample, capacity is known for {st.capacity} of {st.sites} sites, location for {st.location}, and {st.complete} record{st.complete === 1 ? ' is' : 's are'} complete. <Link to="/suppliers">Back to suppliers</Link></p>
    </section>
  )
}

/** For a client candidate with no registry record. */
export function NoRegistryChain() {
  const st = registryStats()
  return (
    <section className="card" data-testid="ownership-chain-none">
      <header><h2>Ownership chain</h2><span className="badge b-neutral">No registry match</span></header>
      <p className="small" style={{ marginTop: 0 }}>No C-05 registry record has this supplier’s name in this supplier’s country, so no owner, operator or site chain is shown. The ownership and capacity on this page are representative values for a client candidate, not registry facts.</p>
      <p className="muted small" style={{ marginBottom: 0 }}>In the registry sample, capacity is known for {st.capacity} of {st.sites} sites, location for {st.location}, and {st.complete} record{st.complete === 1 ? ' is' : 's are'} complete.</p>
    </section>
  )
}
