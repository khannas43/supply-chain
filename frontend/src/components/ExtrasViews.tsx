// How C-12 site hazards, C-11 route status and C-08 export controls look on the screens. They are evidence beside a rating, never a score.
// Nothing here renders when the product is not stored (the demo builds, or its switch is off), so the screens keep their old shape.
import { Fold } from './Fold'
import { Link } from 'react-router-dom'
import { SectionLabel } from './DataStrip'
import { DataTable } from './DataTable'
import { countryCode, registryMatch } from '../data/credibl/registry'
import {
  PROPOSED_NOTE, connection, datesText, destinationCode, destinationsText, endUsersText, exportControl, exportText, formsText, hazardBadge, measuresInForce, noticeLabel, noticeUrl, present,
  quantityText, routeFor, siteHazards, useExtras, KIND_WORD, AUTHORITY_WORD,
} from '../data/credibl/extras'

const LEVEL_BADGE: Record<string, string> = { very_low: 'b-ok', low: 'b-ok', medium: 'b-warn', high: 'b-bad' }
const STATUS_BADGE: Record<string, string> = { severely_reduced: 'b-bad', reduced: 'b-warn', normal: 'b-ok', elevated: 'b-warn' }
type Sup = { id?: string; name: string; country: string }

/** The supplier profile: the ten hazards and water scarcity at the supplier's linked registry site, each with its level, source and date. */
export function SiteHazardsCard({ s }: { s: Sup }) {
  useExtras()
  if (!present.c12()) return null
  const site = registryMatch(s)
  const h = site ? siteHazards(site.site_id) : null
  return (
    <Fold id="site-hazards" data-testid="site-hazards">
      <header><h2>Site hazards (C-12)</h2><SectionLabel credibl="C-12" />{h?.dataset && <span className="muted small">{h.dataset}{h.methodology ? `, method ${h.methodology}` : ''}</span>}</header>
      <p className="muted small" style={{ margin: '0 0 6px' }}>{PROPOSED_NOTE} Hazard levels describe the site's district, not a forecast. They do not change the supplier's rating.</p>
      {!site && <p data-testid="site-hazards-none" className="muted">No registry site is linked to this supplier, so there is no hazard answer to show.</p>}
      {site && !h && <p data-testid="site-hazards-none" className="muted">Credibl holds no hazard answer for {site.name} ({site.site_id}).</p>}
      {h && (
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="hazardName">Hazard</th><th data-info="hazardLevel">Level</th><th data-info="sourceOf" data-filter>Source</th><th data-info="hazardDate">Date</th></tr></thead>
            <tbody>
              {h.rows.map((r) => (
                <tr key={r.id} data-testid={`hazard-${r.id}`}>
                  <td>{r.label}</td>
                  <td>{r.level ? <span className={`badge ${LEVEL_BADGE[r.level]}`}>{r.levelWord}</span> : <span className="badge b-neutral" title={r.reason ?? undefined}>No level: {r.reason}</span>}</td>
                  <td className="small">{r.source ?? <span className="muted">Not stated</span>}</td>
                  <td className="small">{r.date ?? <span className="muted">Not stated</span>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
    </Fold>
  )
}

/** The supply network: one badge per site for its highest hazard, named on hover. */
export function SiteHazardBadge({ siteId }: { siteId: string }) {
  useExtras()
  const h = present.c12() ? siteHazards(siteId) : null
  if (!h) return null
  const b = hazardBadge(h)
  return <span className={`badge ${b.level ? LEVEL_BADGE[b.level] : 'b-neutral'}`} title={b.title} data-testid={`site-hazard-${siteId}`}>Hazard: {b.text}</span>
}

/** The comparison's route column: worst chokepoint status on the main route from the supplier's country to the requirement's destination. */
export function RouteCell({ s, delivery }: { s: Sup; delivery: string }) {
  useExtras()
  if (!present.c11()) return null
  const r = routeFor(countryCode(s.country), destinationCode(delivery, countryCode))
  return (
    <td data-testid={`route-${s.id}`}>
      {r.kind === 'status'
        ? <><span className={`badge ${STATUS_BADGE[r.status]}`}>{r.word}</span><div className="small" title={`Lane ${r.lane}, ${r.covered} of ${r.total} chokepoints have a status this week. ${PROPOSED_NOTE}`}>at {r.chokepoint}{r.week ? ` (${r.week})` : ''}</div></>
        : <span className="muted">{r.text}</span>}
    </td>
  )
}
/** A plain function, not a component: the table's header must stay a real <th data-info="measures"> in the <thead> so it sorts. The screen calls useExtras() to redraw when C-11 arrives. */
export function routeHead() {
  return present.c11() ? <th data-info="searoute" title={`Worst chokepoint status on the main sea route. Evidence only: it changes no rating and no rank. ${PROPOSED_NOTE}`}>Sea route (C-11)</th> : null
}

/** One line for the supplier's country: the strictest measure in force today, or "None in force", or "Not covered". */
export function ExportLine({ country }: { country: string }) {
  useExtras()
  if (!present.c08()) return null
  const v = exportControl(countryCode(country))
  return <div className="small" data-testid="export-line"><strong>Export controls (C-08):</strong> {exportText(v)}{v.kind === 'in_force' && <> · <Link to="/stress">Stress test</Link></>}</div>
}

/** Market overview: the export-controls column for a country code (absent while C-08 is not stored). */
export function exportHead() {
  return present.c08() ? <th title={PROPOSED_NOTE} data-info="measures">Export measures in force (C-08)</th> : null
}
export function ExportCell({ code }: { code: string | null }) {
  useExtras()
  if (!present.c08()) return null
  const v = exportControl(code)
  return (
    <td data-testid={`export-${code ?? 'other'}`}>
      {v.kind === 'in_force'
        ? <><span className="badge b-warn">{v.word}</span><div className="small">{v.scope} · {v.authority} · from {v.since}</div>{v.others > 0 && <div className="muted small">{v.others} more in force</div>}</>
        : <span className="muted">{v.text}</span>}
    </td>
  )
}

/** The stress test: the Chinese measures in force for tungsten, each linked to its notice. The scenario above it stays a labelled "what if". */
export function ChinaMeasuresPanel() {
  useExtras()
  if (!present.c08()) return null
  const list = measuresInForce('CN')
  const c = connection('c08')
  return (
    <Fold id="china-measures" data-testid="china-measures">
      <header><h2>Chinese export measures in force today (C-08)</h2><span className="muted small">{c?.dataset ?? 'C-08'}</span></header>
      <p className="muted small" style={{ margin: '0 0 6px' }}>Evidence from published notices, shown beside the scenario. The scenario is still a what-if: these measures do not set its severity. {PROPOSED_NOTE}</p>
      {list.length === 0 ? <p className="muted" data-testid="china-measures-none">None in force on the day of the answer.</p> : (
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="measure">Measure</th><th data-info="items">Items</th><th data-info="destinations">Destinations</th><th data-info="endUsers">End users</th><th data-info="quantity">Quantity</th><th data-info="dates">Dates</th><th data-info="notice">Notice</th></tr></thead>
            <tbody>
              {list.map((m) => {
                const url = noticeUrl(m.notice_id)
                return (
                  <tr key={m.id} data-testid={`china-measure-${m.id}`}>
                    <td>{KIND_WORD[m.kind] ?? m.kind}<div className="muted small">{AUTHORITY_WORD[m.authority] ?? m.authority}</div></td>
                    <td className="small">{formsText(m)}</td>
                    <td className="small">{destinationsText(m)}</td>
                    <td className="small">{endUsersText(m)}</td>
                    <td className="small">{quantityText(m)}</td>
                    <td className="small">{datesText(m)}</td>
                    <td className="small">{url ? <a href={url} target="_blank" rel="noreferrer noopener">{noticeLabel(m.notice_id)}</a> : noticeLabel(m.notice_id)}</td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        </div>
      )}
    </Fold>
  )
}
