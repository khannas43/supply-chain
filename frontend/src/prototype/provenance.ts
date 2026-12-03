import type { MetricDef } from './data'

// Where a value came from, so client-supplied, Credibl-supplied and manually collected items can be told apart (MI-03).
export type Origin = 'credibl' | 'client' | 'manual' | 'third_party'
export const ORIGIN_LABEL: Record<Origin, string> = {
  credibl: 'Credibl', client: 'Client', manual: 'Collected by the delivery team', third_party: 'Third party',
}
export const ORIGIN_BADGE: Record<Origin, string> = { credibl: 'b-live', client: 'b-ok', manual: 'b-warn', third_party: 'b-neutral' }

export const originOfMetric = (m: MetricDef): Origin => (m.product.includes('Client quote') ? 'client' : 'credibl')
