import { InfoTip } from '../components/InfoTip'
import { Fold } from '../components/Fold'
import { useState } from 'react'
import { DataTable } from '../components/DataTable'
import { api } from '../api/client'
import { useApi } from '../api/hooks'
import type { DeadData, ExternalValue, QuarantineData, QueueData, RunData, SourceHealth, SourceState } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { useApp } from '../components/AppContext'
import { CompletenessBadge, ModeBadge, PageHead, STATE_BADGE, StalenessBadge, Tabs, formatTime } from '../components/ui'
import { fmtDate } from '../prototype/data'
import { NotDelivered } from '../components/NotDelivered'
import { DatasetVersions } from '../components/DatasetVersions'
import { isDelivered, isStandIn } from '../data/products'
import { datasetRow } from '../data/credibl/versions'
import { deliveryOverdue, freshnessOf, freshnessRuleFor } from '../data/freshness'
import { TIER_LABEL, licenceRows } from '../prototype/licence'
import { StoreGate } from '../components/StoreGate'
import { storesFor } from './storeNeeds'
import { STATUS_LABEL, updateReadiness, useReadiness, type ReadyStatus } from '../prototype/readiness'

/** The delivered products read from sample files in the build: not pulled live, so there is no attempt time and no live state. C-01 has no row here. */
// A source the operator has paused, or one whose feed is lost, still shows its live state: the sample label is for the normal case only.
const sampleOf = (s: { id: string; state: SourceState }) => { const m = s.id.match(/C-\d{2}/)?.[0]; return m && isDelivered(m) && s.state !== 'failing' && s.state !== 'paused' ? datasetRow(m) : null }

type Tab = 'sources' | 'readiness' | 'licences' | 'external' | 'runs' | 'quarantine' | 'dead' | 'queue'

const STATUS_BADGE: Record<ReadyStatus, string> = { awaiting: 'b-warn', received: 'b-neutral', confirmed: 'b-ok', blocked: 'b-bad' }

function Readiness() {
  const { user, can } = useAuth()
  const { items, log } = useReadiness()
  const editable = can('config.edit')
  const done = items.filter((i) => i.status === 'confirmed').length
  return (
    <>
      <Fold id="readiness">
        <header><h2>Credibl and input readiness <InfoTip id="secReadiness" /></h2><span className="muted small">{done} of {items.length} confirmed</span></header>
        <p className="muted small" style={{ marginTop: 0 }}>
          Delivery dependencies, not end-user features. Until these are confirmed the prototype uses an API-shaped stand-in, and field names, limits and coverage are assumptions. Kept by the delivery team; each status change is logged.
        </p>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="readyArea" data-filter>Area</th><th data-info="readyItem">Item</th><th data-info="why_matters">Why it matters</th><th>Ref</th><th data-info="owner" data-filter>Owner</th><th data-info="status" data-filter>Status</th><th>Note</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="small">{i.area}</td>
                  <td><strong>{i.item}</strong></td>
                  <td className="small">{i.needed}</td>
                  <td className="small">{i.ref}</td>
                  <td className="small">{i.owner}</td>
                  <td>
                    {editable ? (
                      <select aria-label={`Status of ${i.item}`} value={i.status} onChange={(e) => updateReadiness(i.id, { status: e.target.value as ReadyStatus }, user.name)}>
                        {(Object.keys(STATUS_LABEL) as ReadyStatus[]).map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
                      </select>
                    ) : <span className={`badge ${STATUS_BADGE[i.status]}`}>{STATUS_LABEL[i.status]}</span>}
                    {i.at && <div className="muted small">{i.by}, {formatTime(i.at)}</div>}
                  </td>
                  <td>
                    <input aria-label={`Note for ${i.item}`} value={i.note} disabled={!editable} placeholder="Date, contact or blocker" style={{ width: 180 }}
                      onChange={(e) => updateReadiness(i.id, { note: e.target.value }, user.name)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        {!editable && <p className="muted small" style={{ marginBottom: 0 }}>Your role can view but not change readiness.</p>}
      </Fold>
      <Fold id="readiness-changes">
        <header><h2>Readiness changes</h2><span className="muted small">{log.length}</span></header>
        {log.length === 0 ? <div className="empty">No status changes yet.</div> : (
          <div className="table-wrap"><DataTable>
            <thead><tr><th>When</th><th data-filter>Who</th><th>Item</th><th>From</th><th>To</th></tr></thead>
            <tbody>{log.map((l, k) => <tr key={k}><td>{formatTime(l.at)}</td><td>{l.by}</td><td>{l.item}</td><td>{l.from}</td><td>{l.to}</td></tr>)}</tbody>
          </DataTable></div>
        )}
      </Fold>
    </>
  )
}

function Licences() {
  const rows = licenceRows()
  const unconfirmed = rows.filter((r) => r.rule.tier === 'unconfirmed').length
  return (
    <Fold id="licences">
      <header><h2>Source licences</h2><span className="muted small">{rows.length} sources · {unconfirmed} to be confirmed</span></header>
      <p className="muted small" style={{ marginTop: 0 }}>
        What each source allows on screen and in an export. The display and export rules are proposed; Credibl must confirm data rights before client-facing exports are accepted. An item whose licence is not confirmed is shown with a flag and withheld from exports.
      </p>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th data-info="sourceOf" data-filter>Source</th><th data-info="usedFor">Used for</th><th data-info="licenceRecorded">Licence as recorded</th><th data-info="tier">Tier</th><th data-info="onScreen">On screen</th><th data-info="inExports">In exports</th><th data-info="asOfDate">As of</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="small">{r.source}</td>
                <td className="small">{r.usedFor}</td>
                <td className="small">{r.licence}</td>
                <td><span className={`badge ${r.rule.tier === 'unconfirmed' ? 'b-warn' : 'b-neutral'}`}>{TIER_LABEL[r.rule.tier]}</span></td>
                <td className="small">{r.rule.display}</td>
                <td className="small">{r.rule.exportable ? <span className="badge b-ok">Allowed</span> : <span className="badge b-bad">Withheld</span>}<div className="muted">{r.rule.exportNote}</div></td>
                <td className="small">{r.asOf ? fmtDate(r.asOf) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
    </Fold>
  )
}

// A feed is judged by its own rule (annual, monthly or lagged), not by one number of hours. A source with no rule keeps its policy in hours.
const rule = (s: { id: string }) => freshnessRuleFor(s.id.replace(/^credibl-/, ''))
const stateOf = (s: { id: string; state: SourceState; lastUsable: string | null }): SourceState => {
  const r = rule(s)
  if (!r || s.state === 'failing' || s.state === 'paused') return s.state
  return deliveryOverdue(r, s.lastUsable, new Date().toISOString()) ? 'stale' : 'fresh'
}

interface SourceAlertRow { id: number; sourceId: string; source: string; kind: 'stale' | 'degraded'; detail: string; raisedAt: string; clearedAt: string | null }
const ALERT_KIND = { stale: 'Turned stale', degraded: 'Product degraded' } as const

/** In-app alerts for the Data Steward and the Platform Admin: a Credibl source turned stale, or a product degraded. Nothing shows when there is no open alert. */
function useSourceAlerts() {
  const { user } = useAuth()
  const mine = user.roles.some((r) => r === 'steward' || r === 'admin')
  const alerts = useApi<{ audience: string; open: SourceAlertRow[]; cleared: SourceAlertRow[] }>(mine ? '/source-alerts' : null, { pollMs: 5000 })
  return mine ? alerts.data : null
}

function SourceAlerts({ data }: { data: ReturnType<typeof useSourceAlerts> }) {
  if (!data || data.open.length === 0) return null
  return (
    <section className="notice" role="alert" data-testid="source-alerts">
      <strong>Source alert</strong> <span className="muted small">for the {data.audience}</span>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
        {data.open.map((a) => (
          <li key={a.id} data-testid={`source-alert-${a.sourceId}-${a.kind}`}><span className="badge b-warn">{ALERT_KIND[a.kind]}</span> {a.detail} <span className="muted small">Raised {formatTime(a.raisedAt)}.</span></li>
        ))}
      </ul>
    </section>
  )
}

export function Sources() {
  const [tab, setTab] = useState<Tab>('sources')
  const { can } = useAuth()
  const { openEvidence } = useApp()
  // refreshed in the background: this is where the worker's results appear
  const poll = { pollMs: 5000 }
  const alerts = useSourceAlerts()
  // our copy can be recent while Credibl's own source is late: an open alert for the product says so beside the state of our copy
  const crediblLate = (id: string) => !!alerts?.open.some((a) => a.sourceId === id && a.kind === 'stale')
  const sources = useApi<SourceHealth[]>('/sources', poll)
  const runs = useApi<RunData[]>('/runs', poll)
  const quarantine = useApi<QuarantineData[]>('/quarantine', poll)
  const dead = useApi<DeadData[]>('/dead-letter', poll)
  const external = useApi<ExternalValue[]>(tab === 'external' ? '/external-data' : null, poll)
  const queue = useApi<QueueData>(tab === 'queue' ? '/pipeline/queue' : null, poll)
  const [fix, setFix] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const name = (id: string) => sources.data?.find((s) => s.id === id)?.name ?? id
  const open = (quarantine.data ?? []).filter((q) => q.status === 'quarantined').length
  const failure = sources.error ?? external.error ?? runs.error ?? quarantine.error ?? dead.error ?? queue.error

  const act = async (work: () => Promise<unknown>, after: () => void) => {
    setError(null)
    try {
      await work()
      after()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="page">
      <PageHead title="Source and pipeline health">
        Whether data is flowing and what is stuck. A failed or stale source shows when it last delivered usable data.
      </PageHead>
      {(failure || error) && (
        <div className="notice" role="alert">{error ?? failure} <button className="btn" onClick={() => { sources.reload(); runs.reload(); quarantine.reload(); dead.reload() }}>Retry</button></div>
      )}
      <SourceAlerts data={alerts} />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'sources', label: 'Sources' },
        { id: 'readiness', label: 'Credibl readiness' },
        { id: 'licences', label: 'Licences' },
        { id: 'external', label: 'External data' },
        { id: 'runs', label: 'Runs' },
        { id: 'quarantine', label: `Quarantine (${open})` },
        { id: 'dead', label: `Dead letter (${dead.data?.length ?? 0})` },
        { id: 'queue', label: 'Queue' },
      ]} />

      {tab === 'sources' && (
        <section className="card" style={{ padding: 0 }}>
          {sources.data === null ? <div className="empty" role="status">Loading…</div> : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="sourceOf" data-filter>Source</th><th data-info="sourceMode">Mode</th><th data-info="lastAttempt">Last attempt</th><th data-info="lastUsable">Last usable data</th><th data-info="policy">Policy</th><th data-info="state" data-filter>Our copy</th><th /></tr></thead>
              <tbody>{sources.data.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong>{s.lastError && <div className="small" style={{ color: 'var(--bad)' }}>{s.lastError}</div>}</td>
                  <td>{sampleOf(s) ? <span className="badge b-neutral" title="Loaded from a sample file in the build, not pulled from the supplier">Sample file</span> : <ModeBadge mode={s.mode} />}</td>
                  <td>{sampleOf(s) ? <span className="muted">No pull: read from a sample file</span> : s.lastAttempt && !isStandIn(s.id) ? formatTime(s.lastAttempt) : '—'}</td>
                  <td>{isStandIn(s.id) ? <span className="muted">None delivered</span> : sampleOf(s) ? <>{sampleOf(s)!.publishedOn ? `Published ${fmtDate(sampleOf(s)!.publishedOn!.slice(0, 10))}` : 'Sample answer'}<div className="muted small">{sampleOf(s)!.dataset}</div></> : <>{s.lastUsable ? formatTime(s.lastUsable) : 'never'}{s.hoursSinceUsable != null && <div className="muted small">{Math.round(s.hoursSinceUsable)} h ago</div>}</>}</td>
                  <td>{rule(s) ? <>{freshnessOf(rule(s)!, new Date().toISOString()).cadence}<div className="muted small">{freshnessOf(rule(s)!, new Date().toISOString()).rule}</div></> : <>{s.policyHours} h</>}</td>
                  <td>{isStandIn(s.id) ? <NotDelivered product={s.id} /> : sampleOf(s) ? <span className="badge b-neutral">Sample loaded</span> : <span className={`badge ${STATE_BADGE[stateOf(s)][0]}`}>{STATE_BADGE[stateOf(s)][1]}</span>}{crediblLate(s.id) && <> <span className="badge b-warn" title="An alert is open: Credibl says its own source is late, or our copy is past its limit">Credibl source late</span></>}</td>
                  <td>{can('source.toggle') && <button className="btn" onClick={() => act(() => api.post(`/sources/${s.id}/enabled`, { enabled: !s.enabled }), sources.reload)}>{s.enabled ? 'Pause' : 'Enable'}</button>}</td>
                </tr>
              ))}</tbody>
            </DataTable></div>
          )}
        </section>
      )}

      {tab === 'sources' && <DatasetVersions />}

      {tab === 'readiness' && <StoreGate stores={storesFor('S07:readiness')}><Readiness /></StoreGate>}
      {tab === 'licences' && <Licences />}

      {tab === 'external' && (
        <section className="card" style={{ padding: 0 }}>
          {external.data === null ? <div className="empty" role="status">Loading…</div> : external.data.length === 0 ? (
            <div className="empty">No external data yet. Set CREDIBL_MODE=mock in .env to load sample Credibl data, or http once Credibl gives access.</div>
          ) : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="indicator">Indicator</th><th data-info="figureValue">Value</th><th data-info="asOfDate">As of</th><th data-info="freshness">Freshness</th><th data-info="completenessValue">Completeness</th><th data-info="upstream">Upstream source</th><th data-info="evidenceView">Evidence</th></tr></thead>
              <tbody>{external.data.map((v) => (
                <tr key={v.id}>
                  <td><strong>{v.indicator.replace(/_/g, ' ')}</strong><div className="muted small">{v.country}</div></td>
                  <td>{v.value ?? '—'}<div className="muted small">{v.confidencePct}% confidence</div></td>
                  <td>{formatTime(v.asOf)}</td>
                  <td><StalenessBadge value={v.staleness} /></td>
                  <td><CompletenessBadge value={v.completeness} /></td>
                  <td>{v.originSource ?? '—'}<div className="muted small">{v.attribution}</div></td>
                  <td><button className="btn" onClick={() => openEvidence({ title: `${v.indicator.replace(/_/g, ' ')}, ${v.country}: ${v.headline}`, mode: v.mode, evidence: v.evidence, provenance: v })}>View</button></td>
                </tr>
              ))}</tbody>
            </DataTable></div>
          )}
          <p className="muted small" style={{ padding: '0 16px' }}>Every value shows where it came from, what date it describes, when the provider last refreshed it, and the terms it was licensed under. Values collected from the sample data are labelled Simulated.</p>
        </section>
      )}

      {tab === 'runs' && (
        <section className="card" style={{ padding: 0 }}>
          {runs.data === null ? <div className="empty" role="status">Loading…</div> : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="run">Run</th><th data-info="sourceOf" data-filter>Source</th><th data-info="started">Started</th><th data-info="status" data-filter>Status</th><th data-info="accepted">Accepted</th><th data-info="duplicate">Duplicate</th><th data-info="quarantined">Quarantined</th><th>Note</th></tr></thead>
              <tbody>{runs.data.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.id}</td><td>{name(r.sourceId)}</td><td>{formatTime(r.startedAt)}</td>
                  <td><span className={`badge ${r.status === 'ok' ? 'b-ok' : r.status === 'partial' ? 'b-warn' : 'b-bad'}`}>{r.status}</span></td>
                  <td>{r.accepted}</td><td>{r.duplicate}</td><td>{r.quarantined}</td><td>{r.note}</td>
                </tr>
              ))}</tbody>
            </DataTable></div>
          )}
        </section>
      )}

      {tab === 'quarantine' && (
        <section className="card" style={{ padding: 0 }}>
          {quarantine.data === null ? <div className="empty" role="status">Loading…</div> : quarantine.data.length === 0 ? <div className="empty">Nothing in quarantine.</div> : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="record">Record</th><th data-info="reason">Reason</th><th data-info="badValue">Bad value</th><th data-info="evidenceView">Evidence</th><th data-info="correction">Correction and replay</th></tr></thead>
              <tbody>{quarantine.data.map((q) => (
                <tr key={q.id}>
                  <td><strong className="mono">{q.id}</strong><div className="muted small">{q.sourceName} · {q.sourceRow}</div></td>
                  <td>{q.reason}<div className="muted small">field: {q.field || '—'}</div></td>
                  <td className="mono">{q.badValue || <span className="muted">(empty)</span>}</td>
                  <td><button className="btn" onClick={() => openEvidence({ title: `${q.id}: ${q.reason}`, mode: 'simulated', evidence: { source: q.sourceName, objectKey: q.objectKey, sha256: '(computed when stored)', publishedAt: q.receivedAt, ingestedAt: q.receivedAt } })}>View</button></td>
                  <td>
                    {q.status === 'resolved' ? (
                      <span className="badge b-ok">Resolved by replay</span>
                    ) : q.status === 'replay_requested' ? (
                      <span className="badge b-warn">Replay queued{q.correction ? `: ${q.correction}` : ''}</span>
                    ) : can('quarantine.resolve') ? (
                      <div className="row">
                        <input aria-label={`Corrected value for ${q.id}`} value={fix[q.id] ?? ''} onChange={(e) => setFix({ ...fix, [q.id]: e.target.value })} placeholder="Corrected value" />
                        <button className="btn primary" disabled={!(fix[q.id] ?? '').trim()} onClick={() => act(() => api.post(`/quarantine/${q.id}/replay`, { correction: fix[q.id].trim() }), quarantine.reload)}>Replay</button>
                      </div>
                    ) : <span className="muted small">Steward or Admin only</span>}
                  </td>
                </tr>
              ))}</tbody>
            </DataTable></div>
          )}
          <p className="muted small" style={{ padding: '0 16px' }}>A replay applies your corrected value to the original record and runs it through the same pipeline. If it passes, the item is resolved; if not, it returns here with the new reason. Nothing repairs business meaning automatically.</p>
        </section>
      )}

      {tab === 'dead' && (
        <section className="card" style={{ padding: 0 }}>
          {dead.data === null ? <div className="empty" role="status">Loading…</div> : (
            <div className="table-wrap"><DataTable>
              <thead><tr><th data-info="record">Record</th><th data-info="sourceOf" data-filter>Source</th><th data-info="received">Received</th><th data-info="reason">Reason</th><th data-info="attempts">Attempts</th></tr></thead>
              <tbody>{dead.data.map((d) => (
                <tr key={d.id}><td className="mono">{d.id}</td><td>{d.sourceName}</td><td>{formatTime(d.receivedAt)}</td><td>{d.reason}<div className="muted small mono">{d.objectKey}</div></td><td>{d.attempts}</td></tr>
              ))}</tbody>
            </DataTable></div>
          )}
        </section>
      )}

      {tab === 'queue' && (
        <Fold id="queue">
          <header><h2>Processing queue <InfoTip id="secQueue" /></h2></header>
          {queue.data === null ? <div className="muted" role="status">Loading…</div> : (
            <dl className="kv">
              <dt>Worker backlog</dt><dd>{queue.data.workerBacklog} message{queue.data.workerBacklog === 1 ? '' : 's'} waiting{queue.data.oldestPendingSeconds != null && <span className="muted small"> (oldest {queue.data.oldestPendingSeconds} s)</span>}</dd>
              <dt>Gave up on</dt><dd>{queue.data.deadMessages} message{queue.data.deadMessages === 1 ? '' : 's'}{queue.data.deadMessages > 0 && ' (see Dead letter)'}</dd>
              <dt>Kafka lag</dt><dd className={queue.data.kafka === 'connected' ? '' : 'muted'}>{queue.data.kafka === 'connected' ? 'Connected' : 'Not connected yet. Kafka is added after the core journey.'}</dd>
              <dt>NiFi</dt><dd className={queue.data.nifi === 'connected' ? '' : 'muted'}>{queue.data.nifi === 'connected' ? 'Connected' : 'Not connected yet. Flow status and a link to NiFi will appear here.'}</dd>
            </dl>
          )}
        </Fold>
      )}
    </div>
  )
}
