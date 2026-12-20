import { METRICS } from './data'
import { SRC } from './market'

// Licence handling for every source shown or exported. The display and export rules are PROPOSED
// until Credibl confirms data rights (CQ-10, CR-11): an item whose licence is unconfirmed is shown
// with a flag but withheld from exports.
export type LicenceTier = 'public' | 'attribution' | 'derived' | 'client' | 'unconfirmed'

export const TIER_LABEL: Record<LicenceTier, string> = {
  public: 'Public', attribution: 'Attribution required', derived: 'Credibl-derived', client: 'Client data', unconfirmed: 'To be confirmed',
}

export interface LicenceRule { tier: LicenceTier; display: string; exportable: boolean; exportNote: string }

export function tierOf(licence: string): LicenceTier {
  const l = licence.toLowerCase()
  if (l.includes('to be confirmed') || l.includes('licence not stated') || l.includes('tier')) return 'unconfirmed'
  if (l.includes('client data')) return 'client'
  if (l.includes('credibl-derived') || l.includes('compiled by credibl') || l.includes('translation by credibl') || l.includes('derived by the firm')) return l.includes('attribution') ? 'attribution' : 'derived'
  if (l.includes('attribution')) return 'attribution'
  return 'public'
}

export function ruleFor(licence: string): LicenceRule {
  const tier = tierOf(licence)
  switch (tier) {
    case 'unconfirmed': return { tier, display: 'Shown with a "rights to be confirmed" flag', exportable: false, exportNote: 'Withheld from exports until the licence is confirmed' }
    case 'attribution': return { tier, display: 'Shown with the attribution text', exportable: true, exportNote: 'Exported with the attribution text' }
    case 'derived': return { tier, display: 'Shown as Credibl-derived values; raw feed not shown', exportable: true, exportNote: 'Derived values only; raw feed is not exported' }
    case 'client': return { tier, display: 'Shown to the owning client only', exportable: true, exportNote: 'Exported to the owning client only' }
    default: return { tier, display: 'Shown', exportable: true, exportNote: 'Exported with the source and date' }
  }
}

export interface LicenceRow { key: string; source: string; usedFor: string; licence: string; asOf: string; rule: LicenceRule }

export function licenceRows(): LicenceRow[] {
  const rows: Omit<LicenceRow, 'rule'>[] = [
    { key: 'supply', source: SRC.supply.source, usedFor: 'Market overview: supply and reserves', licence: SRC.supply.licence, asOf: SRC.supply.asOf },
    { key: 'trade', source: SRC.trade.source, usedFor: 'Market overview: trade flows', licence: SRC.trade.licence, asOf: SRC.trade.asOf },
    { key: 'price', source: SRC.price.source, usedFor: 'Market overview price trend (proxy, not a benchmark)', licence: SRC.price.licence, asOf: SRC.price.asOf },
    { key: 'risk', source: SRC.risk.source, usedFor: 'Market overview: country risk; World Monitor-derived scores', licence: `${SRC.risk.licence}. World Monitor display depends on the licence tier (to be confirmed)`, asOf: SRC.risk.asOf },
    ...METRICS.map((m) => ({ key: m.id, source: m.source, usedFor: `Supplier scores: ${m.label}`, licence: m.licence, asOf: m.asOf })),
    { key: 'rmi', source: 'RMI conformant smelter list', usedFor: 'Knock-out rule: smelter conformance', licence: 'Owner, delivery date and licence to be confirmed', asOf: '' },
  ]
  return rows.map((r) => ({ ...r, rule: ruleFor(r.licence) }))
}
