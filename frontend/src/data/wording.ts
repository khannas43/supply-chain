// What people read about a Credibl product: connected, not connected, or not delivered. It follows what is stored in this browser and changes no score:
// which values may be scored is still decided by products.ts alone.
import { PRODUCTS, PRODUCT_BY_ID, undeliveredIn } from './products'
import { crediblHas, crediblLabel, crediblWord } from './credibl/store'

export type ProductState = 'connected' | 'not_connected' | 'not_delivered'
export function productState(id: string): ProductState {
  const p = PRODUCT_BY_ID[id]
  if (p?.status === 'delivered_draft') return 'connected'
  if (p?.reader) return crediblHas(id) ? 'connected' : 'not_connected'
  return 'not_delivered'
}
export const connectedCount = (ids: string[] = PRODUCTS.map((p) => p.id)) => ids.filter((id) => productState(id) === 'connected').length

export { crediblLabel }
export const productLabelFor = (id: string) => crediblLabel(crediblWord(id), id)

export const NOT_DELIVERED = 'Not delivered by Credibl'
export const NOT_CONNECTED = 'Not connected'
/** The state of a product as a short phrase. */
export function stateWords(id: string): string {
  const s = productState(id)
  if (s === 'connected') return 'Connected'
  if (s === 'not_connected') return NOT_CONNECTED
  return `${NOT_DELIVERED}, expected ${PRODUCT_BY_ID[id]?.expected ?? 'date to be confirmed'}`
}

/** The badge beside an invented value: what it says and its tooltip. Null when every product the label names is used in the score. */
export function standInWords(label: string): { text: string; title: string } | null {
  const ids = undeliveredIn(label)
  if (!ids.length) return null
  const states = ids.map(productState)
  const names = ids.join(' and ')
  const many = ids.length > 1
  if (states.includes('not_delivered')) return { text: NOT_DELIVERED, title: `Credibl has not delivered ${names}. The value shown is invented, for layout only.` }
  if (states.includes('not_connected')) return { text: NOT_CONNECTED, title: `Credibl's ${names} ${many ? 'are' : 'is'} not connected here. The value shown is invented, for layout only.` }
  return { text: 'Stand-in value', title: `Invented for a representative supplier. Credibl's ${names} ${many ? 'are connected but their results are' : 'is connected but its result is'} not used in this score.` }
}
