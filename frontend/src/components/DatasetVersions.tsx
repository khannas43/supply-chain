import { InfoTip } from './InfoTip'
import { Fold } from './Fold'
import { DataTable } from './DataTable'
import { useC09 } from '../data/credibl/c09'
import { NotDelivered } from './NotDelivered'
import { CHECK_LABEL, HEALTH_SOURCE_NAME, SOURCE_STATE_LABEL, datasetRows, evidenceText, shortChecksum } from '../data/credibl/versions'
import { fmtDate } from '../prototype/data'
import { crediblBadge } from '../data/credibl/store'
import { countryName, tradeCoverage, tradeCoverages } from '../data/credibl/trade'
import { FigureLine } from './FigureLine'
import { freshnessRuleFor, freshnessOf } from '../data/freshness'

const dateText = (d: string | null) => (d ? fmtDate(d.slice(0, 10)) : '–')

// Source health: the dataset version each data product answered with, its checksum and its check results. Real for C-01 (versions and checks) and
// C-02 (health check); the other products quote their version in every answer but give no checks, and the row says so.
export function DatasetVersions() {
  useC09() // C-09 loads after first paint; this screen follows it
  const rows = datasetRows()
  return (
    <Fold id="dataset-versions" data-testid="dataset-versions">
      <header><h2>Dataset versions and checks <InfoTip id="secDatasets" /></h2><span className="badge b-ok" title="C-01 versions and checks and the health check">{crediblBadge('C-01, C-02')}</span></header>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th data-info="dqProduct" data-filter>Product</th><th data-info="datasetVersion">Dataset version</th><th data-info="published">Published</th><th data-info="checksum">Checksum</th><th data-info="checks">Checks</th><th data-info="behind">Sources behind it</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product}>
                <td><strong>{r.product}</strong><div className="muted small">{r.name}</div></td>
                {!r.delivered && r.sources.length === 0 ? <td colSpan={5}><NotDelivered product={r.product} /></td> : !r.delivered ? (
                  <>
                    <td colSpan={4}><NotDelivered product={r.product} /></td>
                    <td>{r.sources.length
                      ? r.sources.map((s) => <div key={s.id} className="small">{HEALTH_SOURCE_NAME[s.id] ?? s.id}: <span className={`badge ${s.state === 'ok' ? 'b-ok' : 'b-warn'}`}>{SOURCE_STATE_LABEL[s.state] ?? s.state}</span>{s.stale && s.state !== 'stale' && <> <span className="badge b-warn">Stale</span></>} <span className="muted">{s.release} · {dateText(s.releaseDate)}</span></div>)
                      : <span className="muted small">{r.note}</span>}</td>
                  </>
                ) : (
                  <>
                    <td>{r.dataset}{r.waitingCandidate && <div><span className="badge b-warn">A newer version is waiting: {r.waitingCandidate}</span></div>}{r.note && r.sources.length > 0 && <div className="muted small">{r.note}</div>}</td>
                    <td>{dateText(r.publishedOn)}</td>
                    <td>{r.checksum ? <><code title={r.checksum}>{shortChecksum(r.checksum)}</code><details className="figure-details"><summary>Details</summary><span className="muted small figure-details-body">SHA-256 of the version file: {r.checksum}</span></details></> : <span className="muted">{r.product === 'C-02' ? 'One per USGS edition' : 'Not given'}</span>}</td>
                    <td>{r.checks
                      ? <><span className={`badge ${r.checks.status === 'ok' ? 'b-ok' : r.checks.status === 'needs_review' ? 'b-warn' : 'b-neutral'}`}>{CHECK_LABEL[r.checks.status]}</span><div className="muted small">{r.checks.lastChecked ? `Last checked ${dateText(r.checks.lastChecked)}` : 'Never run'} · {r.checks.findings} finding{r.checks.findings === 1 ? '' : 's'}</div></>
                      : <span className="muted small">Credibl gives no checks for this product</span>}</td>
                    <td>{r.sources.length
                      ? r.sources.map((s) => <div key={s.id} className="small">{s.id}: <span className={`badge ${s.state === 'ok' ? 'b-ok' : 'b-warn'}`}>{SOURCE_STATE_LABEL[s.state] ?? s.state}</span>{s.stale && s.state !== 'stale' && <> <span className="badge b-warn">Stale</span></>} <span className="muted">{s.release} · {dateText(s.releaseDate)}</span></div>)
                      : <span className="muted small">{r.note ?? 'No source detail'}</span>}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>“Not yet checked” means the scheduled check has not run: it is not a pass. {evidenceText(['C-01'])}.</p>
      {(() => {
        const cov = tradeCoverage()
        const rule = freshnessRuleFor('C-03')
        const delay = rule ? freshnessOf(rule, new Date().toISOString()).delay : 'no usual delay'
        return (
          <>
          <div className="muted small" data-testid="c03-coverage" style={{ marginBottom: 0 }}>
            C-03 coverage ({cov.country}): latest year {cov.latestYear ?? 'not reported'}{cov.latestMonth ? `, latest month ${cov.latestMonth}` : ''}. Usual delay from the stored answer: <FigureLine f={cov.usualDelay} compact />. Freshness rule: {delay}.
          </div>
          <ul className="small" data-testid="c03-coverage-list" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {tradeCoverages().map((c) => (
              <li key={c.country}>
                {countryName(c.country)}: latest month {c.latestMonth ?? 'not reported'}, Credibl usual delay {c.usualDelay.value ?? 'not reported'}{c.usualDelay.unit ? ` ${c.usualDelay.unit}` : ''}
                {c.stale && <> <span className="badge b-warn">Stale</span></>}
              </li>
            ))}
          </ul>
          </>
        )
      })()}
    </Fold>
  )
}
