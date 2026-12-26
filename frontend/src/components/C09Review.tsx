import { Fold } from './Fold'
import { useState, type ComponentProps } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from './DataTable'
import { crediblBadge } from '../data/credibl/store'
import { STATE_WORD, STATUS_WORD, c09Present, decideHit, decideMatch, decidedHits, effectiveScreening, flagOf, useC09, waitingHits, type Entity, type Hit, type HitReview, type Match } from '../data/credibl/c09'
import { SUPPLIER_BY_ID, fmtDate } from '../prototype/data'
import { C09Badge } from '../prototype/parts'
import { formatTime } from './ui'

type Filter = 'open' | 'done' | 'all'

function Row({ m, editable, ...tr }: { m: Match; editable: boolean } & ComponentProps<'tr'>) {
  const [why, setWhy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const supplier = SUPPLIER_BY_ID[m.supplier_id]
  const act = async (d: 'confirm' | 'reject' | 'reopen') => {
    setBusy(true); setError(null)
    try { await decideMatch(m.id, d, why.trim()); setWhy('') } catch (e) { setError(e instanceof Error ? e.message : 'The decision was not saved.') } finally { setBusy(false) }
  }
  const hits = m.screening.hits ?? []
  const decidable = m.state === 'needs_review'
  return (
    <tr {...tr} data-testid={`c09-review-${m.id}`} data-state={m.state}>
      <td><strong>{supplier?.name ?? m.supplier_id}</strong><div className="muted small">{supplier?.country}</div></td>
      <td>{m.entity_name}<div className="muted small">{m.entity_country ?? ''} · {m.entity_id}</div></td>
      <td>{(m.basis ?? 'name').replace(/_/g, ' ')} · score {m.score ?? 'not given'}<div className="muted small">A name alone never confirms. Needs a person.</div></td>
      <td><C09Badge id={`${m.supplier_id}-${m.entity_id}`} flag={flagOf(effectiveScreening(m.entity_id, m.screening).status)} />{hits[0] && <div className="muted small">{hits[0].list_id.replace(/_/g, ' ')}: {hits[0].listed_name_text?.text ?? 'entry'} ({STATUS_WORD[m.screening.status].toLowerCase()})</div>}</td>
      <td><span className={`badge ${m.state === 'needs_review' ? 'b-warn' : m.state === 'rejected' ? 'b-neutral' : 'b-ok'}`} data-testid={`c09-state-${m.id}`}>{STATE_WORD[m.state]}</span>
        {m.decided_by && <div className="muted small">{m.decided_by}, {formatTime(m.decided_at ?? '')}: {m.reason}</div>}
        <div className="muted small">Checked {fmtDate(m.checked_at.slice(0, 10))} · {m.dataset_version ?? 'dataset not given'}</div></td>
      <td>
        {editable && (decidable || m.state === 'rejected') ? (
          <div style={{ display: 'grid', gap: 6, minWidth: 220 }}>
            <input aria-label={`Reason for ${m.entity_name}`} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (required)" />
            <div className="row">
              {decidable && <button className="btn primary" disabled={busy || why.trim().length < 3} onClick={() => act('confirm')} data-testid={`c09-confirm-${m.id}`}>Confirm</button>}
              {decidable && <button className="btn" disabled={busy || why.trim().length < 3} onClick={() => act('reject')} data-testid={`c09-reject-${m.id}`}>Reject</button>}
              {m.state === 'rejected' && <button className="btn" disabled={busy || why.trim().length < 3} onClick={() => act('reopen')} data-testid={`c09-reopen-${m.id}`}>Reopen</button>}
            </div>
            {error && <div className="notice" role="alert">{error}</div>}
          </div>
        ) : <span className="muted small">{decidable ? 'View only for your role' : ''}</span>}
      </td>
    </tr>
  )
}

function HitRow({ entity, hit, review, editable, ...tr }: { entity: Entity; hit: Hit; review: HitReview | null; editable: boolean } & ComponentProps<'tr'>) {
  const [why, setWhy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const key = hit.designation_key ?? ''
  const act = async (d: 'confirm' | 'reject' | 'reopen') => {
    setBusy(true); setError(null)
    try { await decideHit(entity.entity_id, key, d, why.trim()); setWhy('') } catch (e) { setError(e instanceof Error ? e.message : 'The decision was not saved.') } finally { setBusy(false) }
  }
  const state = review ? review.state : 'needs_review'
  return (
    <tr {...tr} data-testid={`c09-hit-${entity.entity_id}`} data-state={state}>
      <td><strong>{entity.name}</strong><div className="muted small">{entity.country} · {entity.entity_id}</div></td>
      <td>{hit.listed_name_text?.text ?? 'Not given'}<div className="muted small">{(hit.list_id ?? '').replace(/_/g, ' ')} · {hit.authority ?? ''}{hit.listed_on ? ` · listed ${fmtDate(hit.listed_on)}` : ''}</div>
        <div className="muted small">{(hit.measures ?? []).map((m) => m.measure_text?.text).filter(Boolean).slice(0, 3).join('; ')}</div></td>
      <td><span data-testid={`c09-hit-credibl-${entity.entity_id}`}>Credibl: {STATUS_WORD.possible_match}</span> · {(hit.match_basis ?? 'name').replace(/_/g, ' ')} · score {hit.match_score ?? 'not given'}<div className="muted small">A similar name a person should check. It does not mean the company is listed. Credibl's result stays as given; a decision is shown beside it.</div></td>
      <td><span className={`badge ${state === 'needs_review' ? 'b-warn' : state === 'rejected' ? 'b-neutral' : 'b-bad'}`} data-testid={`c09-hit-state-${entity.entity_id}`}>{state === 'needs_review' ? 'Needs review' : state === 'rejected' ? 'Checked: not the listed party' : 'Confirmed: Listed'}</span>
        {review && <div className="muted small" data-testid={`c09-hit-decision-${entity.entity_id}`}>{state === 'rejected' ? 'Cleared' : 'Confirmed'} by {review.decided_by} ({review.decided_role ?? 'role not given'}), {formatTime(review.decided_at)}: {review.reason}</div>}</td>
      <td>
        {editable ? (
          <div style={{ display: 'grid', gap: 6, minWidth: 220 }}>
            <input aria-label={`Reason for ${entity.name}`} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (required)" />
            <div className="row">
              {state === 'needs_review' && <button className="btn primary" disabled={busy || why.trim().length < 3} onClick={() => act('confirm')} data-testid={`c09-hit-confirm-${entity.entity_id}`}>Confirm</button>}
              {state === 'needs_review' && <button className="btn" disabled={busy || why.trim().length < 3} onClick={() => act('reject')} data-testid={`c09-hit-reject-${entity.entity_id}`}>Reject</button>}
              {state === 'rejected' && <button className="btn" disabled={busy || why.trim().length < 3} onClick={() => act('reopen')} data-testid={`c09-hit-reopen-${entity.entity_id}`}>Reopen</button>}
            </div>
            {error && <div className="notice" role="alert">{error}</div>}
          </div>
        ) : <span className="muted small">View only for your role</span>}
      </td>
    </tr>
  )
}

/** Possible sanctions matches waiting for a person. The Data Steward, Risk Analyst and Platform Admin confirm or reject (the server enforces it); everyone else can read. */
export function C09Review({ filter }: { filter: Filter }) {
  const { can } = useAuth()
  const { matches } = useC09()
  if (!c09Present()) return null
  const editable = can('c09.decide')
  const waiting = waitingHits()
  const decided = decidedHits()
  const hitRows = filter === 'open' ? waiting.map((w) => ({ ...w, review: null as HitReview | null })) : filter === 'done' ? decided : [...waiting.map((w) => ({ ...w, review: null as HitReview | null })), ...decided]
  const shown = matches.filter((m) => (filter === 'all' ? true : filter === 'open' ? m.state === 'needs_review' : m.state !== 'needs_review' && m.state !== 'confirmed_identifier'))
  return (
    <Fold id="c09" need={editable && (waiting.length > 0 || matches.some((m) => m.state === 'needs_review'))} state={`${waiting.length + matches.filter((m) => m.state === 'needs_review').length} waiting`} data-testid="c09-review">
      <header><h2>Possible sanctions matches</h2><span className="badge b-ok">{crediblBadge('C-09')}</span></header>
      <p className="muted small" style={{ marginTop: 0 }}>A supplier name that scores 0.85 or more against a company Credibl knows is shown for a person to check. A confirm or reject is recorded in the audit log with your name, the time and your reason. The supplier stays in every comparison either way.</p>
      {!editable && <div className="notice info" data-testid="c09-viewonly">Your role can view but not confirm or reject possible matches.</div>}
      <h3 style={{ fontSize: 14, margin: '8px 0 4px' }}>Companies Credibl screened ({waiting.length} waiting)</h3>
      {hitRows.length === 0 ? <div className="empty" data-testid="c09-hit-empty">{filter === 'open' ? 'No list entry is waiting for review.' : 'No list entry decided yet.'}</div> : (
        <div className="table-wrap" data-testid="c09-hits">
          <DataTable>
            <thead><tr><th data-info="company">Company</th><th data-info="listEntry">List entry</th><th data-info="matchWith">Match</th><th data-info="matchState" data-filter>State</th><th data-info="reviewDecision">Decision</th></tr></thead>
            <tbody>{hitRows.map((r) => <HitRow key={`${r.entity.entity_id}-${r.hit.designation_key}-${r.review?.state ?? 'w'}`} entity={r.entity} hit={r.hit} review={r.review} editable={editable} />)}</tbody>
          </DataTable>
        </div>
      )}
      <h3 style={{ fontSize: 14, margin: '14px 0 4px' }}>Your suppliers matched to a company ({matches.filter((m) => m.state === 'needs_review').length} waiting)</h3>
      {shown.length === 0 ? <div className="empty" data-testid="c09-empty">{filter === 'open' ? 'No possible matches are waiting.' : 'Nothing decided yet.'}</div> : (
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="yourSupplier">Your supplier</th><th data-info="crediblCompany">Credibl company</th><th data-info="matchWith">Match</th><th data-info="screening">Company screening</th><th data-info="matchState" data-filter>State</th><th data-info="reviewDecision">Decision</th></tr></thead>
            <tbody>{shown.map((m) => <Row key={`${m.id}-${m.state}`} m={m} editable={editable} />)}</tbody>
          </DataTable>
        </div>
      )}
    </Fold>
  )
}
