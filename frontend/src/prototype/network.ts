// The supply network for the pilot: a supplier, the plants it supplies and the products those plants make. REPRESENTATIVE: invented for the pilot and
// labelled so on every screen ("Representative network (pilot data pending)"). The client's real plants, products, contracts and volumes are inputs the
// pilot is waiting for (BR-27, BR-30). The record shapes follow the Design Document: a licensed supplier edge, an inferred one, and a hidden one.
//
// An edge is licensed, inferred or unlicensed. Only licensed and inferred edges are drawn; an inferred edge is dashed and labelled "Inferred" and is
// never described as licensed. An unlicensed edge is never drawn, named or counted: the page says only that some links are not shown.
export type EdgeBasis = 'licensed' | 'inferred' | 'unlicensed'

export interface Plant { id: string; name: string; country: string }
export interface Product { id: string; name: string }
export interface Edge {
  id: string; from: string; to: string; kind: 'supplies' | 'makes'; basis: EdgeBasis
  source: string; asOf: string; licence: string
}
/** The client's own assumptions for exposure (BR-27). null = not supplied: never read as zero. */
export interface FlowInput { volumeT: number | null; /** a client-held contract volume to the plant, tonnes a year */ note: string }

export const PLANTS: Plant[] = [
  { id: 'P1', name: 'Plant North', country: 'Netherlands' },
  { id: 'P2', name: 'Plant South', country: 'Germany' },
  { id: 'P3', name: 'Plant East', country: 'Poland' },
]
export const PRODUCTS: Product[] = [
  { id: 'R1', name: 'Carbide inserts' },
  { id: 'R2', name: 'Tungsten rod' },
  { id: 'R3', name: 'Mill products' },
]

const SRC_NET = 'Supply network, pilot sample (Representative)'
const SRC_CLIENT = 'Client plant and product register (Representative)'
const edge = (id: string, from: string, to: string, kind: Edge['kind'], basis: EdgeBasis, asOf = '2026-11-20'): Edge => ({
  id, from, to, kind, basis, asOf,
  source: basis === 'inferred' ? 'Inferred from shared shipping lanes (no licensed source)' : kind === 'makes' ? SRC_CLIENT : SRC_NET,
  licence: basis === 'licensed' ? (kind === 'makes' ? 'Client data, shown to the client' : 'Representative; licence for a real source to be confirmed') : basis === 'inferred' ? 'None: inferred, not licensed' : 'Not licensed for display',
})

// supplier > plant links (which suppliers feed which plants), invented; some inferred, some not licensed
const SUPPLIES: [string, string, EdgeBasis][] = [
  ['A', 'P1', 'licensed'], ['A', 'P2', 'inferred'],
  ['B', 'P1', 'licensed'], ['B', 'P3', 'unlicensed'],
  ['C', 'P2', 'licensed'],
  ['D', 'P1', 'licensed'], ['D', 'P2', 'licensed'], ['D', 'P3', 'unlicensed'],
  ['E', 'P3', 'licensed'], ['F', 'P1', 'licensed'], ['G', 'P1', 'licensed'], ['G', 'P2', 'inferred'],
  ['H', 'P3', 'licensed'], ['I', 'P2', 'licensed'], ['J', 'P3', 'inferred'], ['K', 'P2', 'licensed'],
  ['L', 'P1', 'licensed'], ['L', 'P3', 'licensed'], ['M', 'P2', 'licensed'], ['N', 'P3', 'inferred'],
]
// plant > product links (the client's own register)
const MAKES: [string, string][] = [['P1', 'R1'], ['P1', 'R2'], ['P2', 'R1'], ['P2', 'R3'], ['P3', 'R2'], ['P3', 'R3']]

export const EDGES: Edge[] = [
  ...SUPPLIES.map(([s, p, b]) => edge(`${s}>${p}`, s, p, 'supplies', b)),
  ...MAKES.map(([p, r]) => edge(`${p}>${r}`, p, r, 'makes', 'licensed')),
]

/** Contract volume (t a year) from each supplier to each plant, as the client would give it: invented, and some not supplied. */
export const VOLUME_T: Record<string, number | null> = {
  'A>P1': 300, 'B>P1': 900, 'B>P3': null, 'C>P2': 250, 'D>P1': 400, 'D>P2': 350, 'E>P3': 500, 'F>P1': 200, 'G>P1': 600, 'H>P3': 150, 'I>P2': null, 'K>P2': 180, 'L>P1': 450, 'L>P3': 300, 'M>P2': 220,
}
/** Stock held at each plant (t): not supplied for Plant East. */
export const INVENTORY_T: Record<string, number | null> = { P1: 120, P2: 80, P3: null }
/** Demand for each product (t a year): not supplied for Mill products. */
export const DEMAND_T: Record<string, number | null> = { R1: 900, R2: 700, R3: null }

export interface NetworkView {
  centre: string
  plants: Plant[]
  products: Product[]
  /** The edges that may be shown, licensed and inferred. */
  edges: Edge[]
  /** True when at least one link exists that the licence does not allow us to show. Never a number, never a name. */
  someHidden: boolean
}
/** The bounded view for one supplier: two steps out (plants, then products), licensed and inferred links only. */
export function networkFor(supplierId: string): NetworkView {
  const own = EDGES.filter((e) => e.kind === 'supplies' && e.from === supplierId)
  const shown = own.filter((e) => e.basis !== 'unlicensed')
  const plantIds = [...new Set(shown.map((e) => e.to))]
  const makes = EDGES.filter((e) => e.kind === 'makes' && plantIds.includes(e.from))
  const productIds = [...new Set(makes.map((e) => e.to))]
  return {
    centre: supplierId,
    plants: PLANTS.filter((p) => plantIds.includes(p.id)),
    products: PRODUCTS.filter((r) => productIds.includes(r.id)),
    edges: [...shown, ...makes],
    someHidden: own.some((e) => e.basis === 'unlicensed'),
  }
}

export const NETWORK_LABEL = 'Representative network (pilot data pending)'
