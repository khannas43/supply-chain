// The one table of the firm's data products and whether each has been delivered. Every screen that says whether a product is live,
// a stand-in or not delivered reads it from here, so the answer is the same everywhere. Keep this file free of imports.
//
// delivered_draft: the firm has delivered a first draft (v0.1) and the values can be used as data.
// not_delivered:   nothing has been delivered; any value shown for it in the prototype is an invented stand-in.
export type ProductStatus = 'delivered_draft' | 'not_delivered'

// reader: the product is connected on the sandbox and the prototype has a reader for it. Its answers are stored only when the connection is on, so on a screen where
// they are not loaded the value is still an invented stand-in and the status stays not_delivered. expected: when a product with no reader is due.
export interface DataProduct { id: string; name: string; status: ProductStatus; expected?: string; reader?: boolean }

export const PRODUCTS: readonly DataProduct[] = [
  { id: 'C-01', name: 'Commodity reference', status: 'delivered_draft' },
  { id: 'C-02', name: 'Country supply and reserves', status: 'delivered_draft' },
  { id: 'C-03', name: 'Trade flows', status: 'delivered_draft' },
  { id: 'C-04', name: 'Price references', status: 'delivered_draft' },
  { id: 'C-05', name: 'Producer and asset registry', status: 'delivered_draft' },
  { id: 'C-07', name: 'Country risk scores', status: 'delivered_draft' },
  { id: 'C-08', name: 'Export controls', status: 'not_delivered', reader: true },
  { id: 'C-09', name: 'Sanctions and matching', status: 'not_delivered', reader: true },
  { id: 'C-10', name: 'Tariffs and trade measures', status: 'not_delivered', expected: 'Sprint 2' },
  { id: 'C-11', name: 'Route and chokepoints', status: 'not_delivered', reader: true },
  { id: 'C-12', name: 'Site hazards', status: 'not_delivered', reader: true },
]

export const PRODUCT_BY_ID: Readonly<Record<string, DataProduct>> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]))

/** Sanctions screening and name matching, the product behind every sanctions status shown. */
export const SANCTIONS_PRODUCT = 'C-09'

/** A product that is not in the table counts as not delivered: an unknown product is never presented as live. */
export const isDelivered = (id: string) => PRODUCT_BY_ID[id]?.status === 'delivered_draft'
export const deliveredProducts = () => PRODUCTS.filter((p) => p.status === 'delivered_draft')
export const undeliveredProducts = () => PRODUCTS.filter((p) => p.status === 'not_delivered')

/** Every product id named in a label such as "C-02 / C-07". A client quote file names none. */
export const productIdsIn = (label: string): string[] => label.match(/C-\d{2}/g) ?? []

/** The not-delivered products a label depends on. Empty means the label rests only on delivered data or on a client quote. */
export const undeliveredIn = (label: string): string[] => productIdsIn(label).filter((id) => !isDelivered(id))

/** True when anything the label names has not been delivered. A mixed label such as "C-11 / C-07" counts, because part of its value is invented. */
export const isStandIn = (label: string) => undeliveredIn(label).length > 0

/** A taxonomy source that a delivered Credibl product or a client quote actually feeds. Empty or stand-in labels are not. */
export function hasMvpSource(source: string): boolean {
  if (!source.trim()) return false
  if (isStandIn(source)) return false
  if (productIdsIn(source).some(isDelivered)) return true
  return /client quote/i.test(source)
}

/** "Stand-in until C-08", or "Stand-in until C-11 and C-12" when more than one is missing. Null when nothing is missing. */
export function standInLabel(label: string): string | null {
  const ids = undeliveredIn(label)
  return ids.length ? `Stand-in until ${ids.join(' and ')}` : null
}

/** "Not available · C-08", the wording used where a value is left out because its product is not delivered. */
export const notAvailableLabel = (label: string): string => `Not available · ${undeliveredIn(label).join(' / ')}`

/** What follows "Not delivered" for a product that is connected on the sandbox with a reader built: where its values are not loaded they are still stand-ins. */
export const READER_NOTE = '. Delivered; reader built; connected on the sandbox'

/** The delivery state of a product as a short phrase for status columns. */
export const deliveryLabel = (id: string): string => {
  const p = PRODUCT_BY_ID[id]
  return !p || p.status === 'not_delivered' ? `Not delivered${p?.reader ? READER_NOTE : p?.expected ? `, expected ${p.expected}` : ''}` : 'Delivered, draft v0.1'
}
