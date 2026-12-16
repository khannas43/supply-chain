import { CONFIG, DIMS, DEFAULT_SCENARIO, compare, ratingOf, withDataBasis, type Dim } from './data'
import { addNotifications, addScoreRuns, deliver, pilotState, watchersOf, type MaterialRule, type Notification, type ScoreRun, type SimEvent } from './pilot'
import { auditRecord } from './audit'
import { getSaved } from './saved'

// Re-score (screen 21): when a simulated event hits a selected supplier, run a new score and set it beside the ORIGINAL saved decision snapshot.
// The snapshot is read from the saved comparison and never written. The existing thresholds decide the rating (green below 2.5, red above 3.5); the
// material-change rule is the prototype's (BR-26 is open): a change of rating band, or a move of the overall score by the minimum or more.
const uid = () => Math.random().toString(36).slice(2, 8)

export function crossed(origOverall: number, newOverall: number, rule: MaterialRule): { material: boolean; crossed: string[] } {
  const a = ratingOf(origOverall), b = ratingOf(newOverall)
  const out: string[] = []
  if (rule.bandChange && a !== b) {
    const worse = newOverall > origOverall
    out.push(`rating band changed from ${a} to ${b}`)
    if (b === 'red' && worse) out.push(`crossed the red threshold (above ${CONFIG.redAbove})`)
    else if (b === 'amber' && a === 'green') out.push(`crossed the green threshold (${CONFIG.greenBelow})`)
    else if (a === 'red' || (a === 'amber' && b === 'green')) out.push(`moved back across the ${a === 'red' ? 'red' : 'green'} threshold`)
  }
  if (Math.abs(newOverall - origOverall) >= rule.minDelta - 1e-9) out.push(`overall moved by at least ${rule.minDelta}`)
  return { material: out.length > 0, crossed: out }
}

/** A new score for the supplier under the event, for every saved decision snapshot that ranked it. Pure reading of the saved records. */
export function rescoreEvent(ev: SimEvent): ScoreRun[] {
  const runs: ScoreRun[] = []
  for (const sv of getSaved()) {
    const orig = sv.ranked.find((r) => r.id === ev.supplier_id)
    if (!orig) continue
    const basis = sv.priceReference?.basis ?? 'placeholder'
    const r = withDataBasis(sv.dataBasis ?? 'demonstration', () => compare(sv.selected, sv.weights, sv.requirement, { ...DEFAULT_SCENARIO, severity: ev.severity_pct, durationMonths: ev.duration_months }, basis))
    const now = r.ranked.find((a) => a.supplier.id === ev.supplier_id)
    if (!now) continue
    const dims = Object.fromEntries(DIMS.map((d) => [d.id, now.dims[d.id as Dim] as number]))
    const c = crossed(orig.overall, now.overall!, ev.rule)
    runs.push({
      score_run_id: `sr-${uid()}`, event_id: ev.event_id, event_version: ev.version, decision_id: sv.id, decision_name: sv.name, decision_owner: sv.savedBy, supplier_id: ev.supplier_id, supplier: ev.supplier, simulated: true,
      original: { overall: orig.overall, rating: ratingOf(orig.overall), dims: orig.dims }, rescored: { overall: now.overall!, rating: ratingOf(now.overall!), dims },
      delta: Math.round((now.overall! - orig.overall) * 100) / 100, material: c.material, crossed: c.crossed, rule: ev.rule, computed_at: new Date().toISOString(),
    })
  }
  if (runs.length) {
    addScoreRuns(runs)
    auditRecord('Risk event', `Re-score run for ${ev.supplier} (simulated event version ${ev.version})`, `${runs.length} decision snapshot${runs.length === 1 ? '' : 's'}; ${runs.filter((x) => x.material).length} material`, 'System')
    notifyOf(ev, runs)
  }
  return runs
}
export const hasRuns = (eventId: string, version: number) => pilotState().scoreRuns.some((r) => r.event_id === eventId && r.event_version === version)

/** Notify, for each material re-score, the owner of the original decision and every current watcher of the supplier. Entitlement is rechecked inside deliver(): a revoked or
 *  unentitled person gets a "Suppressed: no current entitlement" record and nothing else. The notice says Simulated. One notice per person per decision. */
function notifyOf(ev: SimEvent, runs: ScoreRun[]) {
  const out: Notification[] = []
  for (const r of runs.filter((x) => x.material)) {
    const title = `SIMULATED: ${ev.supplier} re-scored under a simulated event (${r.original.rating} to ${r.rescored.rating}; ${r.crossed[0] ?? 'material change'})`
    const people = new Map<string, Notification['reason']>([[r.decision_owner, 'decision_owner']])
    for (const w of watchersOf(ev.supplier_id)) if (!people.has(w.user)) people.set(w.user, 'watcher')
    for (const [who, why] of people) out.push(deliver(ev.event_id, who, why, r.decision_id, true, title))
  }
  if (out.length) {
    addNotifications(out)
    auditRecord('Risk event', `Notifications for ${ev.supplier} (simulated)`, `${out.filter((n) => n.delivery === 'Delivered in-app').length} delivered, ${out.filter((n) => n.delivery !== 'Delivered in-app').length} suppressed`, 'System')
  }
}
