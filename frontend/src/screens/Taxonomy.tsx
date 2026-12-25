import { Fold } from '../components/Fold'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { EditGrid } from '../components/EditGrid'
import { DataStrip } from '../components/DataStrip'
import { PageHead, Tabs, formatTime } from '../components/ui'
import { METRICS, DIMS, SUPPLIERS, SUPPLIER_BY_ID, dimensionScore, metricScore, priceReference, ratingOf, type Rating } from '../prototype/data'
import { hasMvpSource } from '../data/products'
import { RagBadge } from '../prototype/parts'
import { WhyLine, indicatorWhy, rollupWhy } from '../prototype/why'
import { isC07Derived, useC07Numbers } from '../prototype/c07'
import { useSelection } from '../prototype/selection'
import { useSettings } from '../prototype/settings'
import {
  L1_DIMENSION, LEVEL1, METRIC_CHOICES, metricLabel, OWNERS, discardTaxDraft, nextCode, publishTaxonomy, saveTaxDraft, startTaxDraft, taxProblems, useTaxonomy,
  type TaxRow,
} from '../prototype/taxonomy'

type Tab = 'taxonomy' | 'rollup' | 'rules' | 'versions'
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export function Taxonomy() {
  const { user, can } = useAuth()
  const tax = useTaxonomy()
  const settings = useSettings()
  const { requirement, selected, priceBasis } = useSelection()
  const [tab, setTab] = useState<Tab>('taxonomy')
  const [note, setNote] = useState(tax.draftNote)
  const [problems, setProblems] = useState<string[]>([])
  const [supplierId, setSupplierId] = useState('A')

  const editor = can('taxonomy.edit')
  const current = tax.versions[0]
  const rows: TaxRow[] = tax.draft ?? current.rows
  const editing = editor && tax.draft != null
  const sameAuthor = tax.draft != null && tax.draftBy === user.name
  const live = tax.draft ? taxProblems(tax.draft) : []

  const c07Numbers = useC07Numbers()
  const supplier = SUPPLIER_BY_ID[supplierId]
  const volume = requirement.volumeT
  const ref = priceReference(selected, volume, priceBasis, requirement.referencePrice)
  // indicator -> Level 2 -> Level 1: each level is the average of the one beneath it
  const indicatorScore = (r: TaxRow): number | null => {
    return r.metric === 'price' ? dimensionScore(supplier, 'price', volume, undefined, ref) : r.metric ? metricScore(supplier, r.metric) : null
  }
  const roll = current.rows.map((r) => {
    const l2 = mean(current.rows.filter((x) => x.level1 === r.level1 && x.level2 === r.level2).map(indicatorScore).filter((x): x is number => x != null))
    const l1 = mean([...new Set(current.rows.filter((x) => x.level1 === r.level1).map((x) => x.level2))]
      .map((name) => mean(current.rows.filter((x) => x.level1 === r.level1 && x.level2 === name).map(indicatorScore).filter((x): x is number => x != null)))
      .filter((x): x is number => x != null))
    return { r, ind: indicatorScore(r), l2, l1 }
  })
  const matches = LEVEL1.every((l1) => {
    const a = roll.find((x) => x.r.level1 === l1)?.l1 ?? null
    const b = dimensionScore(supplier, L1_DIMENSION[l1], volume, undefined, ref)
    return (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 1e-9)
  })

  const doPublish = () => {
    const p = publishTaxonomy(note, user.name)
    setProblems(p)
    if (!p.length) setNote('')
  }
  const edit = (next: TaxRow[]) => { saveTaxDraft(next, note); setProblems([]) }

  return (
    <div className="page">
      <PageHead title="Taxonomy and scoring rules">
        The shared risk taxonomy and the scoring rules in force. Taxonomy changes are drafted by one person and published by another.
      </PageHead>
      <DataStrip representative={['taxonomy structure']}>A proposal for specialist review: the structure is not yet validated or approved (open query CQ-20). Versions are kept in this browser.</DataStrip>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'taxonomy', label: 'Taxonomy' }, { id: 'rollup', label: 'Roll-up example' }, { id: 'rules', label: 'Scoring rules in force' }, { id: 'versions', label: `Versions (${tax.versions.length})` },
      ]} />

      {tab === 'taxonomy' && (
        <Fold id="indicators">
          <header>
            <h2>Level 1, Level 2 and commodity indicators</h2>
            <span>{tax.draft ? <span className="badge b-warn">Draft, {tax.draftBy}</span> : <span className="badge b-ok">Published v{current.v}</span>}</span>
          </header>
          <p className="muted small" style={{ marginTop: 0 }}>The published version scores suppliers: a metric counts under the Level 1 and Level 2 risk it is placed in here. Level 1 is common to every commodity. Level 2 risks sit beneath it. The indicators are specific to tungsten and feed the Level 2 risks; each is owned by a specialist.</p>
          {editor && !tax.draft && (
            <div className="row" style={{ marginBottom: 10 }}>
              <button className="btn primary" onClick={() => startTaxDraft(user.name)}>Start a draft from v{current.v}</button>
              <span className="muted small">The published version stays in force until a different team member publishes the draft.</span>
            </div>
          )}
          {!editor && <p className="muted small">You can read the taxonomy. Analysts and Admins can draft changes.</p>}
          {editing ? (
            <EditGrid label="Taxonomy" editable rows={tax.draft!} onChange={edit}
              columns={[
                { key: 'code', label: 'Code', info: 'code', readOnly: true },
                { key: 'level1', label: 'Level 1', info: 'level1', type: 'select', options: LEVEL1 },
                { key: 'level2', label: 'Level 2 risk', info: 'level2', width: 190 },
                { key: 'indicator', label: 'Commodity indicator', info: 'commodityIndicator', width: 260 },
                { key: 'metric', label: 'Scored metric', info: 'scoredMetric', type: 'select', options: METRIC_CHOICES },
                { key: 'source', label: 'Source', info: 'sourceOf', width: 120 },
                { key: 'owner', label: 'Owner', info: 'owner', type: 'select', options: OWNERS },
              ]}
              makeRow={(): TaxRow => ({ code: nextCode(tax.draft!, LEVEL1[1]), level1: LEVEL1[1], level2: '', indicator: '', metric: '', source: '', owner: OWNERS[1] })} addLabel="Add an indicator" />
          ) : (
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="code">Code</th><th data-info="level1">Level 1</th><th data-info="level2">Level 2 risk</th><th data-info="commodityIndicator">Commodity indicator</th><th data-info="scoredMetric">Scored metric</th><th data-info="sourceOf" data-filter>Source</th><th data-info="owner" data-filter>Owner</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.code}><td className="mono">{r.code}</td><td>{r.level1}</td><td>{r.level2}</td><td>{r.indicator}</td><td className="small" title={r.metric || undefined}>{r.metric ? metricLabel(r.metric) || r.metric : <span className="muted">not scored</span>}</td><td className="small">{hasMvpSource(r.source) ? r.source : <span data-testid={`tax-no-source-${r.code}`}>No source</span>}</td><td className="small">{r.owner}</td></tr>)}</tbody>
              </DataTable>
            </div>
          )}
          {editing && (
            <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: 1, minWidth: 260 }}>
                  <label htmlFor="tx-note">What changed in this version</label>
                  <input id="tx-note" value={note} onChange={(e) => { setNote(e.target.value); saveTaxDraft(tax.draft!, e.target.value); setProblems([]) }} />
                </div>
                <button className="btn primary" onClick={doPublish} disabled={sameAuthor} title={sameAuthor ? 'A different team member must publish your draft' : undefined}>Publish as v{current.v + 1}</button>
                <button className="btn" onClick={() => discardTaxDraft(user.name)}>Discard the draft</button>
              </div>
              {sameAuthor && <p className="muted small">You drafted this change, so a different team member publishes it. Switch user from the menu at the top right.</p>}
              {(problems.length ? problems : live).length > 0 && <ul className="problems" role={problems.length ? 'alert' : undefined}>{(problems.length ? problems : live).map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          )}
        </Fold>
      )}

      {tab === 'rollup' && (
        <Fold id="rollup">
          <header><h2>How a supplier's scores roll up</h2><span className="muted small">Indicators, then Level 2, then Level 1</span></header>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="ru-sup">Supplier</label>
              <select id="ru-sup" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <span className={matches ? 'ok-text small' : 'bad-text small'} role="status">{matches ? 'Level 1 scores match the dimension scores on Comparison.' : 'A Level 1 score differs from Comparison.'}</span>
          </div>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th data-info="level1">Level 1</th><th data-info="level2">Level 2 risk</th><th data-info="commodityIndicator">Indicator</th><th data-info="indicatorScoreTax">Indicator score</th><th data-info="level2Score">Level 2 score</th><th data-info="level1Score">Level 1 score</th></tr></thead>
              <tbody>
                {roll.map(({ r, ind, l2, l1 }) => {
                  const l2Bands = current.rows.filter((x) => x.level1 === r.level1 && x.level2 === r.level2).map((x) => ratingOf(indicatorScore(x)) as Rating)
                  const l1Bands = current.rows.filter((x) => x.level1 === r.level1).map((x) => ratingOf(indicatorScore(x)) as Rating)
                  return (
                  <tr key={r.code}>
                    <td>{r.level1}</td><td>{r.level2}</td><td className="small">{r.indicator}</td>
                    <td>{!hasMvpSource(r.source)
                      ? <><span className="badge b-neutral">No source</span><WhyLine text={indicatorWhy(ind, r.metric, true)} /></>
                      : ind == null
                        ? <><span className="badge b-neutral">Unknown</span><WhyLine text={indicatorWhy(ind, r.metric)} /></>
                        : <><RagBadge rating={ratingOf(ind)} score={c07Numbers || !isC07Derived(METRICS.find((m) => m.id === r.metric)?.product ?? '') ? ind : undefined} /><WhyLine text={indicatorWhy(ind, r.metric)} /></>}</td>
                    <td>{l2 == null ? <span className="badge b-neutral">Unknown</span> : <RagBadge rating={ratingOf(l2)} score={l2} />}<WhyLine text={rollupWhy(l2, l2Bands)} /></td>
                    <td>{l1 == null ? <span className="badge b-neutral">Unknown</span> : <RagBadge rating={ratingOf(l1)} score={l1} />}<WhyLine text={rollupWhy(l1, l1Bands)} /></td>
                  </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>A Level 2 score is the average of its indicators; a Level 1 score is the average of its Level 2 risks. A missing indicator is left out, never counted as a good score. Price uses the {volume} t requirement.</p>
        </Fold>
      )}

      {tab === 'rules' && (
        <>
          <Fold id="rules">
            <header><h2>Scoring rules in force</h2>{can('config.edit') && <Link to="/configuration" className="small">Change them on Configuration</Link>}</header>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="rule">Rule</th><th data-info="ruleValue">Value</th></tr></thead>
                <tbody>
                  <tr><td>Score direction</td><td>1 is most favourable, 5 least</td></tr>
                  <tr><td>Rating bands</td><td>Green below {settings.greenBelow}, red above {settings.redAbove}, amber between</td></tr>
                  <tr><td>Minimum data to rank</td><td>{Math.round(settings.minCoverage * 100)}% of applicable metrics, and at least one per dimension</td></tr>
                  <tr><td>Price score scale</td><td>1 at {Math.round(settings.priceGoodPct * 100)}% of the price reference or less, 5 at {Math.round(settings.priceBadPct * 100)}% or more</td></tr>
                  <tr><td>Default weightings</td><td>{DIMS.map((d) => `${d.short} ${settings.weights[d.id]}%`).join(' · ')}</td></tr>
                  <tr><td>Buyer weighting range</td><td>Each dimension between {settings.weightMin}% and {settings.weightMax}%</td></tr>
                  <tr><td>Weighting profiles</td><td>{settings.profiles.length ? settings.profiles.map((p) => p.label).join(', ') : 'None'}</td></tr>
                </tbody>
              </DataTable>
            </div>
            <p className="muted small" style={{ marginBottom: 0 }}>These are the values every comparison and every issued pack uses; each pack records the values it was built with.</p>
          </Fold>
          <Fold id="rule-history">
            <header><h2>Rule change history</h2><span className="muted small">{settings.log.length} {settings.log.length === 1 ? 'change' : 'changes'}</span></header>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th>When</th><th data-filter>Who</th><th data-info="rule">Rule</th><th>From</th><th>To</th></tr></thead>
                <tbody>
                  {settings.log.map((e, i) => <tr key={i}><td className="small">{formatTime(e.at)}</td><td>{e.by}</td><td>{e.setting}</td><td className="small">{e.from}</td><td className="small">{e.to}</td></tr>)}
                  {!settings.log.length && <tr><td colSpan={5} className="empty">No changes yet. Every rule is at its proposed value.</td></tr>}
                </tbody>
              </DataTable>
            </div>
          </Fold>
        </>
      )}

      {tab === 'versions' && (
        <Fold id="taxonomy-versions">
          <header><h2>Taxonomy versions</h2></header>
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>Version</th><th data-info="published">Published</th><th data-filter>Drafted by</th><th data-filter>Published by</th><th data-info="whatChanged">What changed</th><th data-info="indicators">Indicators</th></tr></thead>
              <tbody>{tax.versions.map((v) => <tr key={v.v}><td><strong>v{v.v}</strong></td><td className="small">{formatTime(v.at)}</td><td>{v.by}</td><td>{v.approvedBy}</td><td>{v.note}</td><td>{v.rows.length}</td></tr>)}</tbody>
            </DataTable>
          </div>
        </Fold>
      )}
    </div>
  )
}
