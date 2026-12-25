import { Fold } from '../components/Fold'
import { revisedSince } from '../data/credibl/risk'
import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { PageHead, formatTime } from '../components/ui'
import { joinParts } from '../data/text'
import { DATA_BASIS_LABEL, DATA_BASIS_UNRECORDED, DECISION_LABEL, DIMS, PRICE_UNRECORDED, fmtDate, STAND_IN_NOTE, SUPPLIER_BY_ID, legacyNotice, usd } from '../prototype/data'
import { useQuotes } from '../prototype/quotes'
import { setShared, snapshot, useSaved, visibleTo } from '../prototype/saved'
import { useAuth } from '../auth/AuthContext'
import { useSettings } from '../prototype/settings'
import { Link } from 'react-router-dom'
import { useEntitled, useMyCustomer } from './Portfolio'

export function SavedComparisons() {
  const everything = useSaved()
  const entitled = useEntitled()
  const { user } = useAuth()
  const customerId = useMyCustomer()
  const [shareMsg, setShareMsg] = useState<string | null>(null)
  // listed to the person who saved it, and to their customer's team once shared, and only for commodities they are entitled to (SC-10)
  const saved = everything.filter((x) => visibleTo(x, user.name, customerId, entitled))
  useQuotes(); useSettings() // today's result moves when quotes or rules change
  const [openId, setOpenId] = useState(saved[0]?.id)
  const cur = saved.find((s) => s.id === openId) ?? saved[0]
  const [clicked, setClicked] = useState(0) // the person's own click on Open fills the two cards below

  // the same inputs, worked out with today's data and rules
  const today = useMemo(() => (cur ? snapshot(cur.selected, cur.weights, cur.requirement, cur.priceReference?.basis ?? 'placeholder', cur.dataBasis ?? 'demonstration') : null), [cur, saved]) // eslint-disable-line react-hooks/exhaustive-deps
  const rankToday = (id: string) => today?.ranked.find((r) => r.id === id)
  const changed = cur ? cur.ranked.some((r) => rankToday(r.id)?.rank !== r.rank || Math.round(rankToday(r.id)?.total ?? -1) !== Math.round(r.total)) || (today?.ranked.length ?? 0) !== cur.ranked.length : false
  const leaderThen = cur?.ranked[0]?.name
  const leaderNow = today?.ranked[0]?.name

  return (
    <div className="page">
      <PageHead title="Saved comparisons">
        Past comparisons kept with their inputs, results and decision, so you can reopen one at a renewal and see what has changed.
      </PageHead>
      <DataStrip credibl={['C-07']} representative={['suppliers', 'quotes']}>Save a comparison from the <Link to="/comparison">Comparison</Link> screen. They are kept in this browser, and belong to a customer and commodity in the build.</DataStrip><div className="row"><span className="badge b-neutral">Pilot path: the decision snapshot</span></div>

      <Fold id="saved">
        <header><h2>Saved</h2><span className="muted small">{saved.length} {saved.length === 1 ? 'comparison' : 'comparisons'}</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Name</th><th data-info="commodity" data-filter>Commodity</th><th data-info="saved">Saved</th><th data-filter>By</th><th data-info="visibleTo">Visible to</th><th data-info="requirementCol">Requirement</th><th data-info="supplierCount">Suppliers</th><th data-info="leaderThen">Leader then</th><th data-info="decisionPack">Decision pack</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {saved.map((s) => (
                <tr key={s.id} className={s.id === cur?.id ? 'sel' : ''}>
                  <td><strong>{s.name}</strong></td><td>{(s.commodity ?? 'tungsten')[0].toUpperCase() + (s.commodity ?? 'tungsten').slice(1)}</td><td className="small">{formatTime(s.savedAt)}</td><td>{s.savedBy}</td><td className="small">{s.shared ? 'Customer team' : 'Only them'}</td>
                  <td className="small">{s.requirement.volumeT} t {s.requirement.form}, {s.requirement.timeframe}</td>
                  <td>{s.selected.length}</td><td>{s.ranked[0]?.name ?? '–'}</td>
                  <td className="small">{s.pack ? `v${s.pack.version}, ${s.pack.recommended}` : <span className="muted">None issued</span>}</td>
                  <td><button className="btn" onClick={() => { setOpenId(s.id); setClicked((n) => n + 1) }} aria-label={`Open ${s.name}`}>Open</button></td>
                </tr>
              ))}
              {!saved.length && <tr><td colSpan={10} className="empty">No saved comparisons for the commodities you are entitled to.</td></tr>}
            </tbody>
          </DataTable>
        </div>
      </Fold>

      {cur && today && (
        <>
          <Fold id="saved-current" need={clicked}>
            <header><h2>{cur.name}</h2><span className="badge b-neutral">Historical result</span></header>
            <dl className="kv" style={{ gridTemplateColumns: '190px 1fr' }}>
              <dt>Saved</dt><dd>{formatTime(cur.savedAt)} by {cur.savedBy}</dd>
              <dt>Who can see it</dt>
              <dd>
                {cur.shared ? 'Everyone at the customer who may see this commodity' : `Only ${cur.savedBy}`}
                {cur.savedBy === user.name && (
                  <label className="row" style={{ gap: 6, display: 'inline-flex', marginLeft: 12 }}>
                    <input type="checkbox" aria-label="Share with my customer's team" checked={!!cur.shared} onChange={(e) => setShareMsg(setShared(cur.id, e.target.checked, user.name))} />
                    Share with my customer's team
                  </label>
                )}
                {shareMsg && <span className="bad-text small" role="alert"> {shareMsg}</span>}
              </dd>
              <dt>Requirement</dt><dd>{cur.requirement.volumeT} t of {cur.requirement.form}, grade {cur.requirement.grade}, {cur.requirement.timeframe}, delivered to {cur.requirement.delivery}{cur.requirement.referencePrice?.usdPerT != null && <>, client reference price USD {cur.requirement.referencePrice.usdPerT.toLocaleString('en-GB')} per tonne APT ({fmtDate(cur.requirement.referencePrice.asOf)}{cur.requirement.referencePrice.source ? `, ${cur.requirement.referencePrice.source}` : ''})</>} <span className="badge b-neutral">{DECISION_LABEL[cur.requirement.decision]}</span></dd>
              <dt>Suppliers</dt><dd>{cur.selected.map((id) => SUPPLIER_BY_ID[id]?.name ?? id).join(', ')}</dd>
              <dt>Weightings</dt><dd>{DIMS.map((d) => `${d.short} ${cur.weights[d.id]}%`).join(' · ')}</dd>
              <dt>Price reference</dt><dd>{cur.priceReference ? joinParts([`${cur.priceReference.label}, ${usd(cur.priceReference.usdPerT)} per tonne`, cur.priceReference.detail, cur.priceReference.notice ?? legacyNotice(cur.priceReference.used)]) : PRICE_UNRECORDED}</dd>
              <dt>Risk scores (C-07)</dt><dd data-testid="saved-risk">{(() => {
                const rv = revisedSince(cur.riskScores)
                if (!rv.recorded) return 'Not recorded: this comparison was saved before the risk score version was kept.'
                return <>Method {cur.riskScores!.methodologyVersion}, release {cur.riskScores!.release ?? 'not stated'}, {cur.riskScores!.computedAt ? `computed ${formatTime(cur.riskScores!.computedAt)}` : `revisions ${Object.entries(cur.riskScores!.revisions).map(([c, n]) => `${c} ${n}`).join(', ') || 'not stated'}`}{cur.riskScores!.inputs && Object.keys(cur.riskScores!.inputs).length > 0 && `, built from ${Object.entries(cur.riskScores!.inputs).map(([p, v]) => `${p} ${v ?? 'no publication'}`).join(', ')}`}. {rv.revised ? <span className="badge b-warn" title={rv.reasons.join('; ')}>Revised since saved: {rv.reasons.join('; ')}</span> : <span className="muted">Unchanged since saved.</span>}</>
              })()}</dd>
              <dt>Data basis</dt><dd>{cur.dataBasis ? joinParts([DATA_BASIS_LABEL[cur.dataBasis], STAND_IN_NOTE]) : DATA_BASIS_UNRECORDED}</dd>
              <dt>Rules in force</dt><dd>Taxonomy {cur.rules.taxonomyVersion != null ? `version ${cur.rules.taxonomyVersion}` : 'version not recorded'}; green below {cur.rules.greenBelow}, red above {cur.rules.redAbove}; minimum data {cur.rules.minCoveragePct}%; price scale {cur.rules.priceGoodPct}% to {cur.rules.priceBadPct}% of the price reference</dd>
              <dt>Decision</dt><dd>{cur.pack ? `Pack v${cur.pack.version} issued ${formatTime(cur.pack.issuedAt)}, recommending ${cur.pack.recommended}, reviewed by ${cur.pack.reviewedBy}` : <span className="muted">No decision pack had been issued when this was saved.</span>}</dd>
            </dl>
            <h3>Results as saved</h3>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="rank">#</th><th data-info="supplierName">Supplier</th><th data-info="overallScore">Overall</th>{DIMS.map((d) => <th data-info={`dim_${d.id}`} key={d.id}>{d.short}</th>)}<th data-info="landedCost">Total landed cost</th><th data-info="confidence" data-filter>Confidence</th></tr></thead>
                <tbody>
                  {cur.ranked.map((r) => (
                    <tr key={r.id}><td><strong>{r.rank}</strong></td><td>{r.name}<div className="muted small">{r.country}</div></td><td>{r.overall.toFixed(2)}</td>
                      {DIMS.map((d) => <td key={d.id}>{r.dims[d.id].toFixed(1)}</td>)}
                      <td>{usd(r.total)}{r.indicative && <> <span className="badge b-warn">Indicative</span></>}</td><td className="small">{r.confidence}</td></tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
            {cur.notRanked.length > 0 && <p className="muted small" style={{ marginBottom: 0 }}>Not ranked then: {cur.notRanked.map((n) => `${n.name} (${n.reasons[0] ?? n.status})`).join('; ')}.</p>}
          </Fold>

          <Fold id="saved-today" need={clicked}>
            <header><h2>The same inputs today</h2><span className="badge b-live">Newly calculated</span></header>
            <p className={changed ? 'small' : 'muted small'} style={{ marginTop: 0 }} role="status">
              {changed
                ? <>The result has moved since this was saved{leaderThen !== leaderNow ? <>: <strong>the leader is now {leaderNow ?? 'none'}</strong>, not {leaderThen}</> : <>, though {leaderNow} still leads</>}. The saved result above is unchanged.</>
                : 'Nothing has changed: today the same inputs give the same ranking and costs.'}
            </p>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="supplierName">Supplier</th><th data-info="rankThen">Rank then</th><th data-info="rankToday">Rank today</th><th data-info="costThen">Cost then</th><th data-info="costToday">Cost today</th><th data-info="changeSince">Change</th></tr></thead>
                <tbody>
                  {cur.ranked.map((r) => {
                    const t = rankToday(r.id)
                    const moved = !t || t.rank !== r.rank || Math.round(t.total) !== Math.round(r.total)
                    return (
                      <tr key={r.id}><td>{r.name}</td><td>{r.rank}</td><td>{t ? t.rank : <span className="badge b-warn">Not ranked</span>}</td><td>{usd(r.total)}</td><td>{t ? usd(t.total) : '–'}</td>
                        <td>{moved ? <span className="badge b-warn">{!t ? 'Dropped out' : t.rank !== r.rank ? `Rank ${r.rank} → ${t.rank}` : 'Cost changed'}</span> : <span className="badge b-ok">No change</span>}</td></tr>
                    )
                  })}
                </tbody>
              </DataTable>
            </div>
            <p className="muted small" style={{ marginBottom: 0 }}>Today's figures use the quotes and rules in force now. Load new quotes on Data & quotes or change a rule on Configuration, then come back to see the difference.</p>
          </Fold>
        </>
      )}
    </div>
  )
}
