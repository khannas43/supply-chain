import { Fold } from './Fold'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { formatTime } from './ui'
import { DataTable } from './DataTable'
import { NotDelivered } from './NotDelivered'
import { FEEDS, useFeedLoss } from '../prototype/feedloss'
import { SPECS, runSync, useSync } from '../prototype/sync'
import { crediblWord } from '../data/credibl/store'
import { datasetRow, storedStamp } from '../data/credibl/versions'
import { useExtras } from '../data/credibl/extras'
import { useC09 } from '../data/credibl/c09'
import { connectedCount, productLabelFor, productState, stateWords } from '../data/wording'

// PF-02: how Credibl data reaches the platform, per product, and what the last pull did.
export function CrediblConnection() {
  const { user, can } = useAuth()
  const sync = useSync()
  useFeedLoss() // re-render when a feed is lost or restored
  useExtras(); useC09() // some stored answers arrive after first paint
  const pulled = FEEDS.filter((f) => crediblWord(f.code) !== 'Sample' && productState(f.code) === 'connected')
  const [open, setOpen] = useState('C-04')
  const [result, setResult] = useState<string | null>(null)
  const spec = SPECS[open]
  const label = FEEDS.find((f) => f.code === open)?.label

  return (
    <Fold id="credibl-connection">
      <header><h2>Credibl connection</h2><span className="muted small">{connectedCount(FEEDS.map((f) => f.code))} of {FEEDS.length} products connected</span></header>
      {pulled.length > 0 && (
        <>
          <h3 style={{ fontSize: 14, margin: '0 0 4px' }}>Pulled from Credibl</h3>
          <div className="table-wrap" data-testid="cc-pulled">
            <DataTable>
              <thead><tr><th data-info="dqProduct">Product</th><th data-info="result">Answers</th><th data-info="lastPull">Last pulled</th><th data-info="datasetVersion">Dataset version</th></tr></thead>
              <tbody>{pulled.map((f) => {
                const at = storedStamp(f.code)?.fetched
                return <tr key={f.code}><td><strong>{f.code}</strong> <span className="small">{f.label}</span></td><td><span className="badge b-ok">{productLabelFor(f.code)}</span></td><td className="small">{at ? formatTime(at) : '–'}</td><td className="small">{datasetRow(f.code)?.dataset ?? '–'}</td></tr>
              })}</tbody>
            </DataTable>
          </div>
        </>
      )}
      <h3 style={{ fontSize: 14, margin: '8px 0 4px' }}>Demonstration</h3>
      <p className="muted small" style={{ marginTop: 0 }}>How a scheduled pull, its field mapping and the quarantine on Source health will work. The pull here is simulated, with representative counts and illustrative payloads (CQ-21, CQ-22); it changes nothing that Credibl sent.</p>
      <div className="row">
        <button className="btn primary" disabled={!can('data.import')} onClick={() => { const r = runSync(user.name); setResult(`${r.ok} feeds pulled, ${r.failed} failed${r.failed ? '; last-known values kept for those' : ''}.`) }}>Run a pull now</button>
        {!can('data.import') && <span className="muted small">Your role can read this but not run a pull.</span>}
        {result && <span className="small" role="status" id="sync-result">{result}</span>}
      </div>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th data-info="dqProduct" data-filter>Product</th><th data-info="schedule">Schedule</th><th data-info="lastPull">Last good pull</th><th data-info="lastAttempt">Last attempt</th><th data-info="fetched">Fetched</th><th data-info="mapped">Mapped</th><th data-info="quarantined">Quarantined</th><th data-info="result" data-filter>Result</th></tr></thead>
          <tbody>
            {FEEDS.map((f) => {
              const a = sync.attempt[f.code], g = sync.lastGood[f.code]
              if (!f.delivered) {
                // never delivered: no pull has happened, so there are no times and no counts to show
                return (
                  <tr key={f.code}>
                    <td><strong>{f.code}</strong> <span className="small">{f.label}</span></td><td className="small">–</td>
                    <td className="small">–</td><td className="small">–</td><td>–</td><td>–</td><td>–</td>
                    <td><NotDelivered product={f.code} /></td>
                  </tr>
                )
              }
              return (
                <tr key={f.code}>
                    <td><strong>{f.code}</strong> <span className="small">{f.label}</span></td><td className="small">{SPECS[f.code].schedule ?? '–'}</td>
                  <td className="small">{formatTime(g.at)}</td><td className="small">{formatTime(a.at)}</td>
                  <td>{a.fetched}</td><td>{a.mapped}</td><td>{a.quarantined}</td>
                  <td><span className={`badge ${a.ok ? 'b-ok' : 'b-bad'}`}>{a.ok ? 'Pulled' : 'Failed'}</span> <span className="small muted">{a.note === 'Pulled and mapped' ? 'All records mapped' : a.note}</span></td>
                </tr>
              )
            })}
          </tbody>
        </DataTable>
      </div>
      <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
        <div className="field"><label htmlFor="cc-feed">Show the field mapping for</label>
          <select id="cc-feed" value={open} onChange={(e) => setOpen(e.target.value)}>{FEEDS.map((f) => <option key={f.code} value={f.code}>{f.code} {f.label}</option>)}</select></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginTop: 8 }}>
        {!spec.endpoint ? (
          <p className="muted" data-testid="cc-undelivered">{productState(open) === 'not_delivered' || !spec.note ? stateWords(open) : spec.note}</p>
        ) : (
          <>
        <div>
          <h3>{label}: mapping</h3>
          <DataTable aria-label={`Field mapping for ${open}`}><thead><tr><th data-info="crediblField">Credibl field</th><th data-info="platformField">Platform field</th></tr></thead>
            <tbody>{spec.fields.map(([a, b]) => <tr key={a}><td className="mono">{a}</td><td>{b}</td></tr>)}</tbody></DataTable>
        </div>
        <div>
          <h3>Illustrative payload from <span className="mono" style={{ textTransform: 'none' }}>{spec.endpoint}</span></h3>
          <pre className="mono small" style={{ margin: 0, padding: 10, background: 'var(--surface-2)', borderRadius: 8, overflow: 'auto' }}>{JSON.stringify(spec.sample, null, 2)}</pre>
        </div>
          </>
        )}
      </div>
    </Fold>
  )
}
