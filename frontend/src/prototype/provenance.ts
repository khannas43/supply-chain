import type { MetricDef } from './data'
import { isStandIn } from '../data/products'

// Where a value came from, so client-supplied, Credibl-supplied and manually collected items can be told apart (MI-03).
export type Origin = 'credibl' | 'client' | 'manual' | 'third_party' | 'stand_in' | 'representative'
export const ORIGIN_LABEL: Record<Origin, string> = {
  credibl: 'Credibl', client: 'Client', manual: 'Collected by the delivery team', third_party: 'Third party', stand_in: 'Stand-in (invented)', representative: 'Representative (client candidate)',
}
export const ORIGIN_BADGE: Record<Origin, string> = { credibl: 'b-live', client: 'b-ok', manual: 'b-warn', third_party: 'b-neutral', stand_in: 'b-sim', representative: 'b-sim' }

// A supplier's metric values for a client candidate are not a record from the supplier's data (no registry, supply or risk record matches the candidate),
// so they read 'Representative (client candidate)', never Credibl. Only a real C-05, C-02 or C-07 record is credited to the firm.
/** Shown instead of a source line wherever a row is a representative value: no real source, date, licence or credit is printed for it. */
export const REPRESENTATIVE_SOURCE = 'Representative value for a client candidate; no registry match'
export const isRepresentativeMetric = (m: MetricDef) => originOfMetric(m) === 'representative'

// a value for a product that has not been delivered is invented, so it is not credited to the firm
export const originOfMetric = (m: MetricDef): Origin => (m.product.includes('Client quote') ? 'client' : isStandIn(m.product) ? 'stand_in' : 'representative')
