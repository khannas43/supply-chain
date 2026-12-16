// The exposure of a simulated event, in one place. The Risk event screen records an event from these rows and the supply network previews the same event from
// them, so the numbers on the two screens are the same numbers by construction (the same function, not a copy). exposureFor lives in pilot.ts.
import { DEMAND_T, INVENTORY_T, VOLUME_T, networkFor } from './network'
import { EXPOSURE_RULE_VERSION, exposureFor, type EventImpact } from './pilot'

export type ImpactRow = Omit<EventImpact, 'impact_id' | 'event_id' | 'event_version' | 'customer_id'>

/** Every plant the supplier is linked to, and every product those plants make, with the inputs used and the exposure worked out from them. An input that is not
 *  supplied is listed as missing and gives no figure: never zero. */
export function impactRowsFor(supplierId: string, severityPct: number, durationMonths: number): ImpactRow[] {
  const view = networkFor(supplierId)
  const rows: ImpactRow[] = []
  for (const p of view.plants) {
    const lines = view.edges.filter((e) => e.kind === 'makes' && e.from === p.id)
    for (const l of lines) {
      const inputs = { volume_t: VOLUME_T[`${supplierId}>${p.id}`] ?? null, inventory_t: INVENTORY_T[p.id] ?? null, demand_t: DEMAND_T[l.to] ?? null, lines_at_plant: lines.length }
      const x = exposureFor(inputs, severityPct, durationMonths)
      rows.push({
        plant_id: p.id, plant: `${p.name}`, product_id: l.to, product: view.products.find((r) => r.id === l.to)?.name ?? l.to, inputs, missing: x.missing,
        exposure_t: x.exposure_t, uncovered_t: x.uncovered_t, demand_share_pct: x.demand_share_pct, rule_version: EXPOSURE_RULE_VERSION, confidence: x.confidence,
      })
    }
  }
  return rows
}

const round1 = (n: number) => Math.round(n * 10) / 10

export interface Totals { exposureT: number | null; uncoveredT: number | null; missing: string[] }
/** The figures for a plant or a product: the sum of its rows. If any row is missing an input the total is incomplete and has no figure. */
export function totalsOf(rows: ImpactRow[]): Totals {
  const missing = [...new Set(rows.flatMap((r) => r.missing))]
  if (missing.length || rows.some((r) => r.exposure_t == null)) return { exposureT: null, uncoveredT: null, missing }
  return { exposureT: round1(rows.reduce((s, r) => s + (r.exposure_t ?? 0), 0)), uncoveredT: round1(rows.reduce((s, r) => s + (r.uncovered_t ?? 0), 0)), missing: [] }
}
export const badgeText = (t: Totals) => (t.exposureT == null ? `Incomplete: missing ${t.missing.join(', ')}` : `${t.exposureT.toLocaleString('en-GB')} t affected, ${(t.uncoveredT ?? 0).toLocaleString('en-GB')} t not covered`)

// ---- the preview on the supply network ----
/** A preview of a simulated event: nothing here is saved. */
export interface Sim { id: string; severity: number; months: number }
export interface SimResult {
  per: { supplier: string; rows: ImpactRow[] }[]
  plants: Record<string, Totals>
  products: Record<string, Totals>
}
/** The same event at one or more suppliers (a country is the suppliers in it), worked out with the rows Risk event uses. */
export function simulate(supplierRefs: string[], severityPct: number, durationMonths: number): SimResult {
  const per = supplierRefs.map((supplier) => ({ supplier, rows: impactRowsFor(supplier, severityPct, durationMonths) }))
  const group = (key: 'plant_id' | 'product_id') => {
    const by: Record<string, ImpactRow[]> = {}
    for (const r of per.flatMap((x) => x.rows)) (by[r[key]] ??= []).push(r)
    return Object.fromEntries(Object.entries(by).map(([k, rows]) => [k, totalsOf(rows)]))
  }
  return { per, plants: group('plant_id'), products: group('product_id') }
}
