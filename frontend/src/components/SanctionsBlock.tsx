import { Fold } from './Fold'
import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { crediblBadge } from '../data/credibl/store'
import {
  FIXED_NOTE, FLAG_WORD, STATE_WORD, STATUS_WORD, c09Present, datasetVersion, flagOf, listsChecked, reasonText, screeningOf, useC09,
} from '../data/credibl/c09'
import { C09Badge } from '../prototype/parts'
import { fmtDate } from '../prototype/data'

const day = (d: string | null | undefined) => (d ? fmtDate(d.slice(0, 10)) : 'no date')

/** The sanctions block on a supplier's profile: the result, the list entries behind it, the lists checked with their dates and credits, and what is not screened. Never a removal. */
export function SanctionsBlock({ supplierId, name }: { supplierId: string; name: string }) {
  useC09()
  if (!c09Present()) return null
  const r = screeningOf(supplierId)
  const lists = listsChecked()
  return (
    <Fold id="sanctions" need={r?.status === 'possible_match' || r?.status === 'listed'} state={r ? STATUS_WORD[r.status] : null} data-testid="sanctions-block">
      <header><h2>Sanctions screening</h2><span className="badge b-ok" title="Credibl C-09, screened against the US, UK and EU lists">{crediblBadge('C-09')}</span></header>
      <p style={{ marginTop: 0 }} data-testid="sanc-result">
        {r ? <><C09Badge id={supplierId} flag={flagOf(r.status)} /> <span className="muted small" data-testid="sanc-result-word">Result: {STATUS_WORD[r.status]}</span></> : <><span className="badge b-neutral" data-testid="sanc-result-word">{STATUS_WORD.not_screened}</span> <span className="muted small" data-testid="sanc-reason">{name} has not been checked with Credibl yet. This is not "no match". The Supplier master has "Check with Credibl".</span></>}
      </p>
      {r && r.status === 'not_screened' && <p className="small" data-testid="sanc-reason">Not screened: {reasonText(r.reason)}.</p>}
      {r && r.coverage === 'partial' && <p className="small"><span className="badge b-warn">Partial</span> A list was not available when this was checked.</p>}
      {r && r.hits.length > 0 && (
        <div className="table-wrap" data-testid="sanc-hits">
          <DataTable>
            <thead><tr><th data-info="listEntry">List entry</th><th data-info="list" data-filter>List</th><th data-info="matchedOn">Matched on</th><th data-info="matchScore">Score</th><th data-info="listedOn">Listed on</th><th data-info="sanctionMeasures">Measures</th><th data-info="listedFor">For</th></tr></thead>
            <tbody>
              {r.hits.map((h, i) => (
                <tr key={`${h.designation_key ?? i}-${h.from}`}>
                  <td>{h.listed_name_text?.text ?? 'Not given'}{h.entry_url && <div className="small"><a href={h.entry_url} rel="noreferrer noopener" target="_blank">List entry</a></div>}</td>
                  <td>{h.list_id ? h.list_id.replace(/_/g, ' ') : 'Not given'}<div className="muted small">{h.authority ?? ''}</div></td>
                  <td>{(h.match_basis ?? 'not given').replace(/_/g, ' ')}<div className="muted small">{h.decision ? `Credibl: ${h.decision.replace(/_/g, ' ')}` : ''}</div></td>
                  <td>{h.match_score ?? '–'}</td>
                  <td>{day(h.listed_on)}</td>
                  <td className="small">{(h.measures ?? []).map((m) => m.measure_text?.text).filter(Boolean).slice(0, 3).join('; ') || (h.kinds ?? []).join(', ') || 'Not given'}</td>
                  <td className="small">{h.from}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {r && r.pending.length > 0 && <p className="small" data-testid="sanc-pending">A possible match with {r.pending.map((m) => m.entity_name).join(', ')} is waiting for review. <Link to="/data-review">Open Data review</Link></p>}
      {r && r.confirmed.length > 0 && <p className="small muted" data-testid="sanc-confirmed">Linked to: {r.confirmed.map((m) => `${m.entity_name} (${STATE_WORD[m.state].toLowerCase()})`).join('; ')}.</p>}
      {r && r.rejected.length > 0 && <p className="small muted">Rejected as the same company: {r.rejected.map((m) => m.entity_name).join(', ')}.</p>}
      <h3 style={{ fontSize: 14, margin: '10px 0 4px' }}>Lists checked</h3>
      <ul className="small" data-testid="sanc-lists" style={{ margin: 0, paddingLeft: 18 }}>
        {lists.length ? lists.map((l) => <li key={l.id}><strong>{l.label}</strong>: release of {day(l.releaseDate)}{l.stale && <> <span className="badge b-warn">Stale</span></>}<div className="muted small">{l.credit}</div></li>) : <li className="muted">The lists and their dates are not stored.</li>}
      </ul>
      <p className="small" style={{ marginBottom: 0 }} data-testid="sanc-fixed-note">{FIXED_NOTE}</p>
      <p className="muted small" style={{ marginBottom: 0 }} data-testid="sanc-source">
        {r ? <>Checked {day(r.checkedAt)} by {r.checkedBy ?? 'not recorded'} · dataset {r.datasetVersion ?? 'not given'}. </> : <>Company list dataset {datasetVersion() ?? 'not given'}. </>}A possible match is a similar name a person should check. It does not mean the company is listed. {FLAG_WORD.listed === 'Listed' ? 'The supplier stays in the comparison whatever the result.' : ''}
      </p>
    </Fold>
  )
}
