import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from './DataTable'
import { crediblBadge } from '../data/credibl/store'
import { STATE_WORD, STATUS_WORD, c09Present, decideMatch, flagOf, useC09, type Match } from '../data/credibl/c09'
import { SUPPLIER_BY_ID, fmtDate } from '../prototype/data'
import { C09Badge } from '../prototype/parts'
import { formatTime } from './ui'

type Filter = 'open' | 'done' | 'all'

function Row({ m, editable }: { m: Match; editable: boolean }) {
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
    <tr data-testid={`c09-review-${m.id}`} data-state={m.state}>
      <td><strong>{supplier?.name ?? m.supplier_id}</strong><div className="muted small">{supplier?.country}</div></td>
      <td>{m.entity_name}<div className="muted small">{m.entity_country ?? ''} · {m.entity_id}</div></td>
      <td>{(m.basis ?? 'name').replace(/_/g, ' ')} · score {m.score ?? 'not given'}<div className="muted small">A name alone never confirms. Needs a person.</div></td>
      <td><C09Badge id={`${m.supplier_id}-${m.entity_id}`} flag={flagOf(m.screening.status)} />{hits[0] && <div className="muted small">{hits[0].list_id.replace(/_/g, ' ')}: {hits[0].listed_name_text?.text ?? 'entry'} ({STATUS_WORD[m.screening.status].toLowerCase()})</div>}</td>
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

/** Possible sanctions matches waiting for a person. The Data Steward, Risk Analyst and Platform Admin confirm or reject (the server enforces it); everyone else can read. */
export function C09Review({ filter }: { filter: Filter }) {
  const { can } = useAuth()
  const { matches } = useC09()
  if (!c09Present()) return null
  const editable = can('c09.decide')
  const shown = matches.filter((m) => (filter === 'all' ? true : filter === 'open' ? m.state === 'needs_review' : m.state !== 'needs_review' && m.state !== 'confirmed_identifier'))
  return (
    <section className="card" data-testid="c09-review">
      <header><h2>Possible sanctions matches</h2><span className="badge b-ok">{crediblBadge('C-09')}</span></header>
      <p className="muted small" style={{ marginTop: 0 }}>A supplier name that scores 0.85 or more against a company Credibl knows is shown for a person to check. A confirm or reject is recorded in the audit log with your name, the time and your reason. The supplier stays in every comparison either way.</p>
      {!editable && <div className="notice info" data-testid="c09-viewonly">Your role can view but not confirm or reject possible matches.</div>}
      {shown.length === 0 ? <div className="empty" data-testid="c09-empty">{filter === 'open' ? 'No possible matches are waiting.' : 'Nothing decided yet.'}</div> : (
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th>Your supplier</th><th>Credibl company</th><th>Match</th><th>Company screening</th><th>State</th><th>Decision</th></tr></thead>
            <tbody>{shown.map((m) => <Row key={`${m.id}-${m.state}`} m={m} editable={editable} />)}</tbody>
          </DataTable>
        </div>
      )}
    </section>
  )
}
