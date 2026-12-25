import { InfoTip } from '../components/InfoTip'
import { Fold } from '../components/Fold'
import { useEffect, useMemo, useState } from 'react'
import { useC09 } from '../data/credibl/c09'
import { DataTable } from '../components/DataTable'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataStrip, repOfSelection } from '../components/DataStrip'
import { PageHead, formatTime } from '../components/ui'
import { DATA_BASIS_UNRECORDED, DECISION_LABEL, DIMS, PRICE_UNRECORDED, RATING_LABEL, SANCTIONS_FLAG_LABEL, STATUS_LABEL, SUPPLIER_BY_ID, compare, isSanctionsFlagged, sanctionsFlagOf, fmtDate, ratingOf, requirementIssues, usd } from '../prototype/data'
import { buildPack, editDraft, issuePack, recordReview, refreshDecision, resetDecision, submitForReview, useDecision, useSaving, type IssuedPack, type PackData } from '../prototype/pack'
import { RagBadge } from '../prototype/parts'
import { WhyLine, overallWhy } from '../prototype/why'
import { useC07Numbers } from '../prototype/c07'
import { aptContentStatement } from '../prototype/reference'
import { joinParts, tidy } from '../data/text'
import { useQuotes } from '../prototype/quotes'
import { useSelection } from '../prototype/selection'
import { enforce } from '../prototype/access'
import { useActiveCommodity } from '../prototype/commodity'
import type { Rating } from '../prototype/data'
import { BestBadge } from '../prototype/filters'

const rating = (r: string) => r as Rating

/** c07Numbers: may this viewer see World Monitor (C-07) numbers? If not, those cells carry the rating only. */
export function csvOf(p: PackData, version?: number, c07Numbers = false) {
  const q = (x: string | number) => `"${String(x).replace(/"/g, '""')}"`
  const row = (...c: (string | number)[]) => c.map(q).join(',')
  const L: string[] = []
  L.push(row('Decision pack', version ? `version ${version}` : 'preview', p.generatedAt))
  L.push('')
  L.push(row('1. Summary and recommendation'))
  L.push(row('Decision type', p.requirement.decision ? DECISION_LABEL[p.requirement.decision] : 'not recorded'))
  L.push(row('Requirement', `${p.requirement.volumeT} t ${p.requirement.form} ${p.requirement.grade}`, p.requirement.timeframe, p.requirement.delivery))
  if (p.requirement.referencePrice?.usdPerT != null) L.push(row('Client reference price', Math.round(p.requirement.referencePrice.usdPerT), 'USD per tonne APT', p.requirement.referencePrice.asOf, p.requirement.referencePrice.source))
  L.push(row('Recommended', p.recommendation.name))
  if (p.recommendation.sanctionsFlag) L.push(row('Sanctions flag on the recommended supplier', p.recommendation.sanctionsFlag, 'The flag does not block the decision; the people deciding weigh it.'))
  p.recommendation.reasons.forEach((r) => L.push(row('Reason', r)))
  L.push(row('Rationale', p.recommendation.rationale))
  L.push('')
  L.push(row('2. Suppliers considered'))
  L.push(row('Best choice', p.bestChoice ? p.bestChoice.line : 'Not recorded'))
  L.push(row('Supplier', 'Country', 'Status', 'Best choice', 'Sanctions flag', 'Reason', 'Total landed cost (USD)', 'Price basis', 'Data completeness (%)', 'Confidence'))
  p.considered.forEach((c) => L.push(row(c.name, c.country, c.status, p.bestChoice ? (p.bestChoice.ids.includes(c.id) ? (p.bestChoice.joint ? 'Joint best choice' : 'Best choice') : '') : 'Not recorded', (c.sanctions ?? 'Not recorded') + (c.screening ? ` (${c.screening.line})` : ''), c.reasons.join('; '), Math.round(c.total), c.priceBasis, c.coveragePct, c.confidence)))
  L.push('')
  L.push(row('3. Scores and ratings'))
  L.push(row('Data basis', ...(p.dataBasis ? [p.dataBasis.label, p.dataBasis.notice] : [DATA_BASIS_UNRECORDED])))
  L.push(row('Per tonne WO3 conversion', aptContentStatement()))
  p.ranked.forEach((r) => L.push(row('WO3 content used', r.name, r.assay === undefined ? 'Not recorded' : r.assay === null ? 'Not available' : `${r.assay.pct}%`, r.assay?.label ?? '')))
  L.push(row('Price reference', ...(p.priceReference ? [p.priceReference.label, `${Math.round(p.priceReference.usdPerT)} USD per tonne`, tidy(p.priceReference.detail), p.priceReference.notice] : [PRICE_UNRECORDED])))
  L.push(row('Rank', 'Supplier', 'Overall', ...DIMS.map((d) => d.label), 'Data completeness (%)', 'Confidence'))
  p.ranked.forEach((r) => L.push(row(r.rank, r.name, r.overall.toFixed(2), ...DIMS.map((d) => r.dims[d.id].toFixed(2)), r.coveragePct, r.confidence)))
  L.push('')
  L.push(row('4. Weightings used'))
  L.push(row(...DIMS.map((d) => `${d.short} ${p.weights[d.id]}%`)))
  if (p.differsFromDefault) L.push(row('Ranking under default weightings', p.defaultRanking.join(' > ') || 'none'))
  L.push('')
  L.push(row('5. Robustness'))
  L.push(row('Case', 'Leading supplier', 'Result'))
  p.robustness.forEach((r) => L.push(row(r.label, r.leader ?? 'none ranked', r.same ? 'Same leader' : 'Leader changes')))
  L.push('')
  L.push(row('6. Landed-cost build-up'))
  L.push(row('Supplier', 'Goods (USD)', 'Freight, insurance, handling (USD)', 'Duties and tariffs (USD)', 'Total (USD)', 'Per t WO3 (USD)', 'Price basis', 'Note'))
  p.ranked.forEach((r) => L.push(row(r.name, Math.round(r.goods), r.unknownCosts?.some((k) => k !== 'tariff') ? `Partly unknown (${r.unknownCosts?.filter((k) => k !== 'tariff').join(', ')}): ${Math.round(r.freight)} known` : Math.round(r.freight), r.unknownCosts?.includes('tariff') ? 'Unknown' : Math.round(r.tariff), Math.round(r.total), (r.perTonneWo3 == null ? '' : Math.round(r.perTonneWo3)), r.priceBasis, r.costNote)))
  L.push('')
  L.push(row('7. Detailed assessment of the three highest-ranked suppliers'))
  L.push(row('Supplier', 'Metric', 'Score', 'Source', 'As of', 'Stale', 'Licence'))
  p.detail.forEach((d) => d.metrics.forEach((m) => {
    if (!m.exportable) L.push(row(d.name, m.label, 'Withheld', 'Withheld: licence to be confirmed', '', '', m.licence))
    else L.push(row(d.name, m.label + (m.standIn ? ` (${m.standIn})` : ''), m.notAvailable ?? (m.score == null ? 'Unknown' : m.c07 && !c07Numbers ? (RATING_LABEL[m.rating as Rating] ?? m.rating) : m.score.toFixed(2)), m.score == null ? '' : m.source, m.score == null ? '' : m.asOf, m.stale ? 'Yes' : 'No', m.licence))
  }))
  L.push('')
  L.push(row('8. Evidence, assumptions and known gaps'))
  L.push(row('Evidence', p.confidence))
  p.assumptions.forEach((a) => L.push(row('Assumption', a)))
  p.gaps.forEach((g) => L.push(row('Known gap', g)))
  if (p.simulatedEvents?.length) {
    L.push('')
    L.push(row('9. Simulated events and mitigation (SIMULATED: not real incidents)'))
    L.push(row('Simulated', 'Event', 'Version', 'Supplier', 'Severity (%)', 'Duration (months)', 'Material-change rule'))
    p.simulatedEvents.forEach((e) => {
      L.push(row('Simulated', e.event_id, e.version, e.supplier, e.severity_pct, e.duration_months, e.rule))
      e.impacts.forEach((i) => L.push(row('Simulated', 'Impact', e.event_id, i.plant, i.product, i.exposure)))
      e.rescores.forEach((r) => L.push(row('Simulated', 'Re-score', e.event_id, r.decision, `Original ${r.original}`, `Re-scored ${r.rescored}`, r.material ? 'Material' : 'Not material', r.crossed)))
      e.actions.forEach((a) => L.push(row('Simulated', 'Action', e.event_id, `${a.plant}, ${a.product}`, a.title, `Owner ${a.owner}`, `Due ${a.due}`, a.status, a.status === 'Closed' ? `Closed by ${a.closed_by} at ${a.closed_at}` : '', a.evidence)))
    })
  }
  L.push(row('Rules in force', `Taxonomy ${p.rules.taxonomyVersion != null ? 'version ' + p.rules.taxonomyVersion : 'version not recorded'}`, `Green below ${p.rules.greenBelow}`, `Red above ${p.rules.redAbove}`, `Minimum data ${p.rules.minCoveragePct}%`, `Price scale ${p.rules.priceGoodPct}% to ${p.rules.priceBadPct}%`, `Default weightings ${DIMS.map((d) => `${d.short} ${p.rules.defaultWeights[d.id]}%`).join(' ')}`, `Last configuration change ${p.rules.lastChange}`))
  L.push(row('Credibl versions in force when issued'))
  if (p.crediblVersions?.length) p.crediblVersions.forEach((v) => L.push(row(v.product, v.dataset ?? '', [v.methodology, v.revisions && Object.keys(v.revisions).length ? `revisions ${Object.entries(v.revisions).map(([c, n]) => `${c} ${n}`).join(' ')}` : '', v.inputs && Object.keys(v.inputs).length ? `built from ${Object.entries(v.inputs).map(([p, d]) => `${p} ${d ?? 'none'}`).join(' ')}` : ''].filter(Boolean).join('; '), v.fetchedAt ?? '')))
  else L.push(row('Credibl versions not recorded'))
  L.push('')
  L.push(row('Credits'))
  if (p.credits === undefined) L.push(row('Credit lines not recorded: this pack was issued before they were kept'))
  else if (p.credits.length === 0) L.push(row('No Credibl data in this pack'))
  else p.credits.forEach((c) => L.push(row('Credit', c)))
  return L.join('\n')
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <div style={{ marginTop: 16 }}><h3 style={{ margin: '0 0 6px' }}>{n}. {title}</h3>{children}</div>
}

// withhold: an issued pack is an export, so items whose licence is not confirmed are withheld. A preview shows them with a flag.
export function PackView({ p, withhold = false }: { p: PackData; withhold?: boolean }) {
  const c07Numbers = useC07Numbers()
  return (
    <div className="pack paper">
      <Section n={1} title="Summary and recommendation">
        <p style={{ margin: '0 0 6px' }}>{p.requirement.decision && <><strong>{DECISION_LABEL[p.requirement.decision]}.</strong> </>}Requirement: <strong>{p.requirement.volumeT} t of {p.requirement.form}</strong> ({p.requirement.grade}) over {p.requirement.timeframe}, delivered to {p.requirement.delivery}.</p>
        {p.requirement.referencePrice?.usdPerT != null && <p className="small" style={{ margin: '0 0 6px' }}><strong>Client reference price:</strong> {clientRefText(p.requirement.referencePrice)}</p>}
        <p style={{ margin: '0 0 6px' }}>Recommended supplier: <strong>{p.recommendation.name}</strong>.</p>
        {p.recommendation.sanctionsFlag && <p className="flag-line" role="alert" data-testid="pack-flag-line" style={{ margin: '0 0 6px' }}><strong>{p.recommendation.sanctionsFlag}.</strong> The recommended supplier carries a sanctions flag. The flag does not block the decision; it is for the people deciding to weigh.</p>}
        <ul style={{ margin: '0 0 6px', paddingLeft: 18 }}>{p.recommendation.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <p style={{ margin: 0 }}><em>Rationale recorded: </em>{p.recommendation.rationale}</p>
      </Section>

      <Section n={2} title="Suppliers considered">
        <p className="small" style={{ margin: '0 0 6px' }} data-testid="pack-best-line"><strong>Best choice:</strong> {p.bestChoice ? p.bestChoice.line : 'Not recorded: this pack was issued before the best choice was kept.'}{p.bestChoice && p.bestChoice.ids.length > 0 && !p.bestChoice.ids.includes(p.recommendation.id) && <> The recommended supplier is not the best choice; the recommendation and its recorded rationale stand.</>}</p>
        <div className="table-wrap"><DataTable hidePagerUpTo={10}>
          <thead><tr><th data-info="supplierName">Supplier</th><th data-info="status" data-filter>Status</th><th data-info="bestChoice">Best choice</th><th data-info="sanctionsFlag">Sanctions flag</th><th data-info="reason">Reason</th><th data-info="landedCost">Total landed cost</th><th data-info="priceBasis">Price basis</th><th data-info="dataShare">Data</th><th data-info="confidence" data-filter>Confidence</th></tr></thead>
          <tbody>{p.considered.map((c) => (
            <tr key={c.id}><td>{c.name}<div className="muted small">{c.country}{c.emerging && ' · emerging'}</div></td>
              <td><span className={`badge ${c.status === 'Ranked' ? 'b-ok' : c.status === STATUS_LABEL.excluded || c.status === 'Excluded' ? 'b-bad' : 'b-warn'}`}>{c.status}</span></td>
              <td className="small" data-testid={`pack-best-${c.id}`}>{p.bestChoice ? (p.bestChoice.ids.includes(c.id) ? <BestBadge best={p.bestChoice} id={`pack-${c.id}`} /> : '–') : <span className="muted">Not recorded</span>}</td>
              <td className="small">{c.sanctions ?? 'Not recorded'}{c.screening && <div className="muted small" data-testid={`pack-screening-${c.id}`}>{c.screening.line}</div>}</td>
              <td className="small">{c.reasons.length ? c.reasons.join('. ') : '–'}{c.missing.length > 0 && <div className="muted">Missing: {c.missing.join('; ')}</div>}</td>
              <td className="small">{usd(c.total)}{c.indicative && ' (indicative)'}</td>
              <td className="small">{c.priceBasis}</td><td className="small">{c.coveragePct}%</td><td className="small">{c.confidence}</td></tr>
          ))}</tbody></DataTable></div>
      </Section>

      <Section n={3} title="Scores and ratings">
        <p className="small" style={{ margin: '0 0 6px' }}>
          <strong>Data basis:</strong> {p.dataBasis ? joinParts([p.dataBasis.label, p.dataBasis.notice]) : DATA_BASIS_UNRECORDED}
        </p>
        <p className="small" style={{ margin: '0 0 6px' }}>
          <strong>Price reference:</strong> {p.priceReference ? joinParts([`${p.priceReference.label}, ${usd(p.priceReference.usdPerT)} per tonne`, p.priceReference.detail, p.priceReference.notice]) : PRICE_UNRECORDED}
        </p>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="rank">#</th><th data-info="supplierName">Supplier</th><th data-info="overallScore">Overall</th>{DIMS.map((d) => <th data-info={`dim_${d.id}`} key={d.id}>{d.short}</th>)}<th data-info="dataShare">Data</th><th data-info="confidence" data-filter>Confidence</th></tr></thead>
          <tbody>{p.ranked.map((r) => (
            <tr key={r.id}><td>{r.rank}</td><td>{r.name}</td><td><RagBadge rating={ratingOf(r.overall)} score={r.overall} /><WhyLine text={overallWhy(r.dims, r.overall)} id={`pack-${r.id}`} /></td>
              {DIMS.map((d) => <td key={d.id}><RagBadge rating={rating(r.ratings[d.id])} score={r.dims[d.id]} /></td>)}
              <td className="small">{r.coveragePct}%{r.staleMetrics > 0 && <div className="muted">{r.staleMetrics} stale</div>}</td><td className="small">{r.confidence}</td></tr>
          ))}</tbody></DataTable></div>
      </Section>

      <Section n={4} title="Weightings used">
        <p style={{ margin: '0 0 4px' }}>{DIMS.map((d) => `${d.label} ${p.weights[d.id]}%`).join(' · ')}</p>
        {p.differsFromDefault
          ? <p className="muted small" style={{ margin: 0 }}>These differ from the defaults. Ranking under the default weightings: {p.defaultRanking.join(' › ') || 'none'}.</p>
          : <p className="muted small" style={{ margin: 0 }}>These are the default weightings.</p>}
      </Section>

      <Section n={5} title="Robustness">
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="stressCase">Case</th><th data-info="leader">Leading supplier</th><th data-info="result" data-filter>Result</th></tr></thead>
          <tbody>{p.robustness.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.leader ?? 'none ranked'}</td><td>{r.same ? 'Same leader' : 'Leader changes'}</td></tr>)}</tbody></DataTable></div>
      </Section>

      <Section n={6} title="Landed-cost build-up">
        <p className="muted small" style={{ margin: '0 0 6px' }}>Per t WO₃ uses {aptContentStatement()}</p>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="supplierName">Supplier</th><th data-info="goods">Goods</th><th data-info="freightAll">Freight, insurance, handling</th><th data-info="duties">Duties and tariffs</th><th data-info="landedTotal">Total</th><th data-info="perWo3">Per t WO₃</th><th data-info="wo3Used">WO₃ content used</th><th data-info="basis">Basis</th><th data-info="sourceAsOf">Source and date</th></tr></thead>
          <tbody>{p.ranked.map((r) => (
            <tr key={r.id}><td>{r.name}</td><td>{usd(r.goods)}</td><td>{r.unknownCosts?.some((k) => k === 'freight' || k === 'insurance' || k === 'handling') ? <span className="badge b-warn" title={`Unknown: ${r.unknownCosts?.filter((k) => k !== 'tariff').join(', ')}`}>Partly unknown</span> : usd(r.freight)}</td><td>{r.unknownCosts?.includes('tariff') ? <span className="badge b-warn">Unknown</span> : usd(r.tariff)}</td><td><strong>{usd(r.total)}</strong></td><td>{(r.perTonneWo3 == null ? '–' : usd(r.perTonneWo3))}</td>
              <td className="small" data-testid={`pack-assay-${r.id}`}>{r.assay === undefined ? 'Not recorded' : r.assay === null ? 'Not available' : <>{r.assay.pct}% <span className="muted">({r.assay.label})</span></>}</td>
              <td className="small">{r.indicative ? <span className="badge b-warn">Indicative</span> : <span className="badge b-ok">Quoted</span>} {r.costNote}</td><td className="small">{r.priceBasis}</td></tr>
          ))}</tbody></DataTable></div>
      </Section>

      <Section n={7} title="Detailed assessment of the three highest-ranked suppliers">
        {p.detail.map((d) => (
          <div key={d.name} style={{ marginBottom: 12 }}>
            <strong>{d.name}</strong> <span className="muted small">{d.country}</span>
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="metric">Metric</th><th data-info="score">Score</th><th data-info="sourceOf" data-filter>Source</th><th data-info="asOfDate">As of</th></tr></thead>
              <tbody>{d.metrics.map((m) => (
                m.exportable || !withhold ? (
                <tr key={m.label}><td>{m.label}{m.standIn && <div><span className="badge b-sim">{m.standIn}</span></div>}</td><td>{m.notAvailable ? <span className="badge b-neutral">{m.notAvailable}</span> : m.score == null ? <span className="badge b-neutral">Unknown</span> : <RagBadge rating={rating(m.rating)} score={m.c07 && !c07Numbers ? undefined : m.score} />}</td>
                  <td className="small">{m.score == null ? '–' : m.source}{m.stale && ' (stale)'}<div className="muted">{m.score == null ? '' : m.licence}</div>{!m.exportable && <div><span className="badge b-warn">Rights to be confirmed: would be withheld from the issued pack</span></div>}</td><td className="small">{m.score == null || !m.asOf ? '–' : fmtDate(m.asOf)}</td></tr>
              ) : (
                <tr key={m.label}><td>{m.label}</td><td colSpan={3} className="small"><span className="badge b-bad">Withheld</span> Licence to be confirmed; the value is not included in the issued pack or its exports.</td></tr>
              )
              ))}</tbody></DataTable></div>
          </div>
        ))}
      </Section>

      <Section n={8} title="Evidence, assumptions and known gaps">
        <p className="small" style={{ margin: '0 0 6px' }}>{p.confidence}</p>
        <strong className="small">Assumptions</strong>
        <ul className="small" style={{ margin: '2px 0 8px', paddingLeft: 18 }}>{p.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        <strong className="small">Known data gaps</strong>
        <ul className="small" style={{ margin: '2px 0 8px', paddingLeft: 18 }}>{p.gaps.map((a) => <li key={a}>{a}</li>)}</ul>
        <strong className="small">Rules in force when this pack was built</strong>
        <p className="small" style={{ margin: '2px 0 0' }}>
          Green below {p.rules.greenBelow}, red above {p.rules.redAbove}; minimum data {p.rules.minCoveragePct}%; price score 1 at {p.rules.priceGoodPct}% of the price reference or less, 5 at {p.rules.priceBadPct}% or more;
          taxonomy {p.rules.taxonomyVersion != null ? `version ${p.rules.taxonomyVersion}` : 'version not recorded'}; default weightings {DIMS.map((d) => `${d.short} ${p.rules.defaultWeights[d.id]}%`).join(', ')}; buyer range {p.rules.weightMin}% to {p.rules.weightMax}%; comparison cap: {p.rules.limit == null ? 'none' : p.rules.limit}.
          Last configuration change: {p.rules.lastChange.includes('T') ? formatTime(p.rules.lastChange) : p.rules.lastChange}.
        </p>
        <strong className="small">Credibl versions in force when issued</strong>
        {p.crediblVersions?.length ? (
          <ul className="small" data-testid="pack-credibl-versions" style={{ margin: '2px 0 0', paddingLeft: 18 }}>
            {p.crediblVersions.map((v) => (
              <li key={v.product}>{v.product} {v.dataset}{v.methodology ? `; methodology ${v.methodology}` : ''}{v.revisions && Object.keys(v.revisions).length > 0 ? `; revisions ${Object.entries(v.revisions).map(([c, n]) => `${c} ${n}`).join(', ')}` : ''}{v.inputs && Object.keys(v.inputs).length > 0 ? `; built from ${Object.entries(v.inputs).map(([p, d]) => `${p} ${d ?? 'no publication'}`).join(', ')}` : ''}{v.fetchedAt ? `; fetched ${formatTime(v.fetchedAt)}` : ''}{v.shown?.length ? <><div className="muted" data-testid={`pack-shown-${v.product}`}>{v.stated ? `${v.stated}. ` : ''}Shown when this pack was built (evidence only, no rating or rank changed):</div><ul style={{ margin: '2px 0 4px', paddingLeft: 18 }}>{v.shown.map((t, n) => <li key={n}>{t}</li>)}</ul></> : null}</li>
            ))}
          </ul>
        ) : <p className="small muted" style={{ margin: '2px 0 0' }}>Credibl versions not recorded.</p>}
        <strong className="small" style={{ display: 'block', marginTop: 6 }}>Credits</strong>
        {p.credits === undefined ? <p className="small muted" style={{ margin: '2px 0 0' }} data-testid="pack-credits">Credit lines not recorded: this pack was issued before they were kept.</p>
          : p.credits.length === 0 ? <p className="small muted" style={{ margin: '2px 0 0' }} data-testid="pack-credits">No Credibl data in this pack.</p>
          : <ul className="small" data-testid="pack-credits" style={{ margin: '2px 0 0', paddingLeft: 18 }}>{p.credits.map((c) => <li key={c}>{c}</li>)}</ul>}
      </Section>
      {p.simulatedEvents && p.simulatedEvents.length > 0 && (
        <Section n={9} title="Simulated events and mitigation">
          <p className="small" style={{ margin: '0 0 6px' }}><span className="badge b-sim">Simulated</span> These are simulated events on representative inputs, not real incidents. Each is linked to its impact and to the actions taken.</p>
          {p.simulatedEvents.map((e) => (
            <div key={e.event_id} className="small" data-testid="pack-event" style={{ marginBottom: 10 }}>
              <strong>Simulated: {e.supplier}</strong> ({e.event_id}, version {e.version}; {e.severity_pct}% for {e.duration_months} months). Rule: {e.rule}.
              <ul style={{ margin: '2px 0', paddingLeft: 18 }}>
                {e.impacts.map((i) => <li key={i.plant + i.product}>Impact: {i.plant}, {i.product}: {i.exposure}</li>)}
                {e.rescores.map((r) => <li key={r.decision}>Re-score against “{r.decision}”: {r.original} to {r.rescored}, {r.material ? 'material' : 'not material'} ({r.crossed})</li>)}
                {e.actions.map((a) => <li key={a.action_id} data-testid="pack-action">Action: {a.title} ({a.plant}, {a.product}); owner {a.owner}; due {a.due}; <strong>{a.status}</strong>{a.status === 'Closed' && <> by {a.closed_by} at {formatTime(a.closed_at!)}; evidence: {a.evidence}</>}</li>)}
              </ul>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}

/** "USD 41,000 per tonne APT, 15 Nov 2026. Representative sample client reference." */
const clientRefText = (r: { usdPerT: number | null; asOf: string; source: string }) => joinParts([`USD ${Math.round(r.usdPerT ?? 0).toLocaleString('en-GB')} per tonne APT, ${fmtDate(r.asOf)}`, r.source])

export function Decision() {
  useC09() // C-09 loads after first paint; this screen follows it
  const { user } = useAuth()
  const c07Numbers = useC07Numbers()
  const commodity = useActiveCommodity()
  const [exportMsg, setExportMsg] = useState<string | null>(null)
  const { selected, requirement, weights, scenario, limit, priceBasis, dataBasis } = useSelection()
  const { version: qv } = useQuotes()
  const { draft, packs } = useDecision()
  const [viewing, setViewing] = useState<IssuedPack | null>(null)
  const [comment, setComment] = useState('')
  const reqIssues = requirementIssues(requirement)
  const overLimit = (limit != null && selected.length > limit) || reqIssues.length > 0 // an incomplete requirement pauses the comparison, so nothing can be recommended

  const res = useMemo(() => compare(overLimit ? [] : selected, weights, requirement, undefined, priceBasis), [selected, weights, requirement, overLimit, qv, priceBasis, dataBasis])
  const rankedIds = res.ranked.map((a) => a.supplier.id)
  const recId = draft.recommendId && rankedIds.includes(draft.recommendId) ? draft.recommendId : null
  const rationaleOk = draft.rationale.trim().length >= 10
  const preview = useMemo(() => (recId ? buildPack({ ids: selected, req: requirement, weights, scenario, recommendId: recId, rationale: draft.rationale, priceBasis, dataBasis }) : null), [recId, selected, requirement, weights, scenario, draft.rationale, qv, priceBasis, dataBasis])
  const { saving, failed } = useSaving()
  const reviewing = saving === 'confirm' || saving === 'return'
  // nothing reads as done until the server has confirmed it
  const review = reviewing ? null : draft.review
  const submitted = draft.submitted && saving !== 'submit'
  const confirmed = review?.outcome === 'confirmed'
  const awaiting = (submitted || reviewing) && !review
  const shownPacks = saving === 'issue' ? packs.slice(0, -1) : packs
  // another person may submit or review while this page is open
  const typing = () => ['why', 'rec'].includes(document.activeElement?.id ?? '')
  useEffect(() => {
    const read = () => { void refreshDecision(typing) }
    window.addEventListener('focus', read)
    const timer = draft.submitted && !draft.review ? window.setInterval(read, 15000) : undefined
    return () => { window.removeEventListener('focus', read); window.clearInterval(timer) }
  }, [draft.submitted, draft.review])
  const sameUser = draft.recordedBy === user.name
  const stale = draft.recommendId && !recId

  const status = confirmed ? ['b-ok', 'Reviewed and confirmed'] : review?.outcome === 'returned' ? ['b-bad', 'Returned for changes'] : awaiting ? ['b-warn', 'Awaiting second-person review'] : ['b-neutral', 'Draft']

  return (
    <div className="page">
      <PageHead title="Decision & pack">
        Record the recommendation, have a second team member review it, then issue a versioned pack. An issued pack is never changed.
      </PageHead>
      <DataStrip credibl={['C-01', 'C-05', 'C-07', 'C-09', 'C-08', 'C-11', 'C-12']} representative={repOfSelection(selected)}>The pack prints to PDF and downloads a CSV summary; PDF, Excel or both is still to be confirmed. Saved comparisons are built: they are the decision snapshot a simulated event is re-scored against. Formal client approval is still to come.</DataStrip>

      <Fold id="recommendation" need={reqIssues.length > 0 || overLimit || stale || failed === 'submit'}>
        <header><h2>Recommendation</h2><span className={`badge ${status[0]}`}>{status[1]}</span></header>
        {reqIssues.length > 0 && <div className="notice" role="alert">The requirement is incomplete: {reqIssues.join(' ')} <Link to="/requirement">Complete it</Link>.</div>}
        {limit != null && selected.length > limit && <div className="notice" role="alert">{selected.length} suppliers are selected but the cap is {limit}. <Link to="/requirement">Remove {selected.length - limit}</Link>.</div>}
        {rankedIds.length === 0 ? <div className="empty">No supplier is ranked yet. Check the <Link to="/comparison">comparison</Link>.</div> : (
          <>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="field">
                <label htmlFor="rec">Recommended supplier (ranked suppliers only)</label>
                <select id="rec" value={recId ?? ''} onChange={(e) => editDraft({ recommendId: e.target.value || null })}>
                  <option value="">Choose…</option>
                  {res.ranked.map((a, i) => <option key={a.supplier.id} value={a.supplier.id}>{i + 1}. {a.supplier.name} ({a.overall!.toFixed(1)})</option>)}
                </select>
              </div>
              {stale && <span className="bad-text small" role="alert">The earlier choice is no longer ranked. Choose again.</span>}
              {recId && isSanctionsFlagged(SUPPLIER_BY_ID[recId]) && <p className="flag-line" role="alert" data-testid="rec-flag-line" style={{ margin: '6px 0 0' }}><strong>{SANCTIONS_FLAG_LABEL[sanctionsFlagOf(SUPPLIER_BY_ID[recId])]}.</strong> {SUPPLIER_BY_ID[recId].name} carries a sanctions flag. You can still recommend it: the flag does not block the decision, and it goes into the pack.</p>}
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="why">Rationale (at least a sentence)</label>
              <textarea id="why" rows={3} value={draft.rationale} onChange={(e) => editDraft({ rationale: e.target.value })} placeholder="Why this supplier, and what the buyer should watch." />
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn primary" onClick={() => submitForReview(user.name)} disabled={!recId || !rationaleOk || draft.submitted || confirmed || !!saving}>{saving === 'submit' ? 'Saving…' : 'Submit for review'}</button>
              {!recId || !rationaleOk ? <span className="muted small">Choose a supplier and write a rationale to submit.</span> : null}
              {draft.recordedBy && <span className="muted small">Recorded by {draft.recordedBy}{draft.recordedAt && `, ${formatTime(draft.recordedAt)}`}</span>}
            </div>
          </>
        )}
        {failed === 'submit' && <div className="notice" role="alert" data-testid="save-failed">The recommendation was not submitted: the server did not confirm the save. What you wrote is still here; try again.</div>}
      </Fold>

      <Fold id="review" need={(awaiting && !sameUser) || failed === 'confirm' || failed === 'return'} state={awaiting ? 'Awaiting review' : review ? (confirmed ? 'Confirmed' : 'Returned') : null}>
        <header><h2>Second-person review <InfoTip id="secReview" /></h2></header>
        {(failed === 'confirm' || failed === 'return') && <div className="notice" role="alert" data-testid="save-failed">The review was not saved: the server did not confirm it. Your comment is still here; try again.</div>}
        {!awaiting && !review && <p className="muted" style={{ margin: 0 }}>Submit the recommendation first. A different team member then reviews the comparison and the pack.</p>}
        {awaiting && (
          <>
            <p style={{ marginTop: 0 }}>Awaiting review of the recommendation by a second team member.</p>
            {sameUser
              ? <div className="notice info">You recorded this recommendation, so you cannot review it. Sign in as another team member (use the identity switch) to confirm or return it.</div>
              : (
                <>
                  <div className="field"><label htmlFor="rc">Review comment</label><textarea id="rc" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} /></div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn primary" disabled={!!saving} onClick={() => recordReview(user.name, 'confirmed', comment, () => setComment(''))}>{saving === 'confirm' ? 'Saving…' : 'Confirm the comparison and pack'}</button>
                    <button className="btn" onClick={() => recordReview(user.name, 'returned', comment, () => setComment(''))} disabled={comment.trim() === '' || !!saving} title={comment.trim() === '' ? 'Say what needs changing' : undefined}>{saving === 'return' ? 'Saving…' : 'Return for changes'}</button>
                  </div>
                </>
              )}
          </>
        )}
        {review && (
          <p style={{ margin: 0 }}>
            <span className={`badge ${review.outcome === 'confirmed' ? 'b-ok' : 'b-bad'}`}>{review.outcome === 'confirmed' ? 'Confirmed' : 'Returned'}</span> by {review.by}, {formatTime(review.at)}.
            {review.comment && <> “{review.comment}”</>}
            {review.outcome === 'returned' && ' Change the recommendation or rationale and submit again.'}
          </p>
        )}
      </Fold>

      <Fold id="issue" need={(confirmed && !!preview) || exportMsg || failed === 'issue'} state={`${shownPacks.length} issued`}>
        <header><h2>Issue the pack</h2><span className="muted small">{shownPacks.length} issued so far</span></header>
        {exportMsg && <div className="notice" role="alert">{exportMsg}</div>}
        {failed === 'issue' && <div className="notice" role="alert" data-testid="save-failed">The pack was not issued: the server did not confirm it. Try again.</div>}
        <div className="row">
          <button className="btn primary" disabled={!confirmed || !preview || !!saving} onClick={() => preview && issuePack(user.name, preview)}>{saving === 'issue' ? 'Saving…' : `Issue pack version ${packs.length + 1}`}</button>
          {!confirmed && <span className="muted small">A pack can be issued only after the review is confirmed.</span>}
          <button className="btn" onClick={resetDecision} disabled={!draft.recommendId && !draft.rationale}>Start a new decision</button>
        </div>
        {shownPacks.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <DataTable>
              <thead><tr><th>Version</th><th data-info="issued">Issued</th><th data-filter>By</th><th data-info="reviewedBy" data-filter>Reviewed by</th><th data-info="recommended">Recommended</th><th /></tr></thead>
              <tbody>
                {[...shownPacks].reverse().map((k) => (
                  <tr key={k.version}>
                    <td><strong>v{k.version}</strong></td><td>{formatTime(k.issuedAt)}</td><td>{k.issuedBy}</td><td>{k.reviewedBy}</td><td>{k.data.recommendation.name}</td>
                    <td className="row"><button className="btn" onClick={() => setViewing(k)}>Open</button>
                      <button className="btn" onClick={() => { const r = enforce(user, commodity, 'export'); if (r.allowed) { setExportMsg(null); download(`decision-pack-v${k.version}.csv`, csvOf(k.data, k.version, c07Numbers)) } else setExportMsg(`Export refused: ${r.reason}`) }}>CSV</button></td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </Fold>

      {viewing && (
        <Fold id="pack-view" need={viewing?.version} aria-label={`Issued pack version ${viewing.version}`}>
          <header>
            <h2>Issued pack v{viewing.version} <span className="badge b-ok">Issued, read-only</span></h2>
            <span className="row no-print"><button className="btn" onClick={() => window.print()}>Print or save as PDF</button><button className="btn" onClick={() => setViewing(null)}>Close</button></span>
          </header>
          <p className="muted small" style={{ marginTop: 0 }}>Issued {formatTime(viewing.issuedAt)} by {viewing.issuedBy}; reviewed by {viewing.reviewedBy}. This snapshot does not change when quotes or weightings change.</p>
          <PackView p={viewing.data} withhold />
        </Fold>
      )}

      {preview && !viewing && (
        <Fold id="preview">
          <header><h2>Pack preview</h2><span className="badge b-warn">Not issued</span></header>
          <PackView p={preview} />
        </Fold>
      )}
    </div>
  )
}
