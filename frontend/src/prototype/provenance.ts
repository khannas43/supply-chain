import type { MetricDef } from './data'
import { isStandIn } from '../data/products'

// Where a value came from, so client-supplied, Credibl-supplied and manually collected items can be told apart (MI-03).
export type Origin = 'credibl' | 'client' | 'manual' | 'third_party' | 'stand_in'
export const ORIGIN_LABEL: Record<Origin, string> = {
  credibl: 'Credibl', client: 'Client', manual: 'Collected by the delivery team', third_party: 'Third party', stand_in: 'Stand-in (invented)',
}
export const ORIGIN_BADGE: Record<Origin, string> = { credibl: 'b-live', client: 'b-ok', manual: 'b-warn', third_party: 'b-neutral', stand_in: 'b-sim' }

// a value for a product that has not been delivered is invented, so it is not credited to the firm
export const originOfMetric = (m: MetricDef): Origin => (m.product.includes('Client quote') ? 'client' : isStandIn(m.product) ? 'stand_in' : 'credibl')
