import { Fold } from './Fold'
import { Link } from 'react-router-dom'

import { FigureLine, confidenceText } from './FigureLine'
import { type Chain, type ChainParty, locationText, normaliseName, registryAssets, registryStats } from '../data/credibl/registry'
import { FIXED_NOTE, STATUS_WORD, c09Present, companiesOfSite, effectiveScreening, flagOf, useC09 } from '../data/credibl/c09'
import { C09Badge } from '../prototype/parts'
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

/** The companies behind a site from C-09 (operator and owners, with their identifiers and screening result), each linked to every site it operates or owns. Shares come from C-05. */
const eff = (id: string) => effectiveScreening(id)

function Companies({ chain }: { chain: Chain }) {
  useC09() // C-09 loads after first paint; this screen follows it
  if (!c09Present()) return null
  const found = companiesOfSite(chain.siteId)
  if (!found.length) return <p className="muted small" data-testid="company-layer" style={{ marginBottom: 0 }}>No company is linked to this site in C-09.</p>
  const siteName = (id: string) => registryAssets().find((a) => a.site_id === id)?.name ?? id
  const share = (name: string) => { const p = chain.owners.find((o) => normaliseName(o.name) === normaliseName(name)); const v = p?.share ? shownValue(p.share) : null; return v != null ? `${(Number(v) * 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%` : null }
  return (
    <div data-testid="company-layer">
      <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Companies behind this site <span className="badge b-ok" title="Credibl C-09">{crediblBadge('C-09')}</span></h3>
      <ul className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        {found.map(({ entity: e, roles }) => {
          const others = [...new Set((e.roles ?? []).filter((r) => r.site_id !== chain.siteId).map((r) => `${r.role} of ${siteName(r.site_id)}`))]
          const sh = roles.includes('owner') ? share(e.name) : null
          return (
            <li key={e.entity_id} data-testid={`company-${e.entity_id}`}>
              <strong>{e.name}</strong> <span className="muted">({e.country})</span>: {[...new Set(roles)].join(' and ')} here{sh && <> · share {sh}</>} <C09Badge id={e.entity_id} flag={flagOf(eff(e.entity_id).status)} />{eff(e.entity_id).reviews.length > 0 && <div className="muted small" data-testid={`company-decision-${e.entity_id}`}>Credibl: {STATUS_WORD[eff(e.entity_id).credibl]} ({(e.screening.hits ?? []).map((h) => `${h.listed_name_text?.text ?? 'entry'}, ${(h.list_id ?? '').replace(/_/g, ' ')}`).join('; ')}). {eff(e.entity_id).reviews.map((r) => `${r.state === 'rejected' ? 'Cleared' : 'Confirmed'} by ${r.decided_by} (${r.decided_role ?? 'role not given'}), ${r.decided_at.slice(0, 10)}: ${r.reason}`).join('; ')}</div>}
              <div className="muted small">{[...(e.identifiers ?? []).map((i) => [i.scheme.toUpperCase(), i.value, i.status ? `(${i.status})` : ''].filter(Boolean).join(' ')), others.length ? `also ${others.join('; ')}` : 'no other site'].join(' · ')}</div>
            </li>
          )
        })}
      </ul>
      <p className="muted small" style={{ marginBottom: 0 }}>{FIXED_NOTE}</p>
    </div>
  )
}

/** Owner > operator > site from a real C-05 record. Every null stays "Not reported", with the registry's reason where it gives one. */
export function OwnershipChain({ chain, need }: { chain: Chain; need?: unknown }) {
  const st = registryStats()
  return (
    <Fold id={`ownership-chain:${chain.siteId}`} need={need} data-testid="ownership-chain">
      <header><h2>Ownership chain</h2><span className="badge b-ok" title="A C-05 registry record, matched on country and name">{crediblBadge('C-05')}</span></header>
      {!chain.detailStored && <p className="muted small">Site detail is not stored. The list row is shown; nothing is filled in from a bundled file.</p>}
      <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        {chain.owners.length > 1 ? chain.owners.map((o, i) => <PartyLine key={i} role={`Owner ${i + 1}`} p={o} />) : <PartyLine role="Owner" p={chain.owner} />}
        <PartyLine role="Operator" p={chain.operator} />
        <li data-testid="chain-Site"><strong>Site:</strong> {chain.site} ({chain.assetType}, {chain.country})</li>
      </ol>
      <Companies chain={chain} />
      <dl className="kv" style={{ gridTemplateColumns: '160px 1fr', marginTop: 10 }}>
        <dt>Capacity</dt><dd data-testid="chain-capacity"><FigureLine f={chain.capacity} /></dd>
        <dt>Location</dt><dd data-testid="chain-location">{locationText(chain.location) ?? <span className="muted">Not reported ({missingText(chain.location.missing_reason).toLowerCase()})</span>}</dd>
        <dt>Mine life</dt><dd data-testid="chain-minelife">{chain.mineLife ? <FigureLine f={chain.mineLife} /> : <span className="muted">Not applicable to this asset type</span>}</dd>
        <dt>Registry record</dt><dd>{chain.completeness.status === 'complete' ? 'Complete' : `Partial, missing: ${chain.completeness.missing.map((m) => m.replace(/_/g, ' ')).join(', ') || 'none named'}`}</dd>
      </dl>
      <p className="muted small" style={{ marginBottom: 0 }} data-testid="registry-honesty">In the registry sample, capacity is known for {st.capacity} of {st.sites} sites, location for {st.location}, and {st.complete} record{st.complete === 1 ? ' is' : 's are'} complete. <Link to="/suppliers">Back to suppliers</Link></p>
    </Fold>
  )
}

/** For a client candidate with no registry record. */
export function NoRegistryChain() {
  const st = registryStats()
  return (
    <Fold id="ownership-chain" data-testid="ownership-chain-none">
      <header><h2>Ownership chain</h2><span className="badge b-neutral">No registry match</span></header>
      <p className="small" style={{ marginTop: 0 }}>No C-05 registry record has this supplier’s name in this supplier’s country, so no owner, operator or site chain is shown. The ownership and capacity on this page are representative values for a client candidate, not registry facts.</p>
      <p className="muted small" style={{ marginBottom: 0 }}>In the registry sample, capacity is known for {st.capacity} of {st.sites} sites, location for {st.location}, and {st.complete} record{st.complete === 1 ? ' is' : 's are'} complete.</p>
    </Fold>
  )
}
