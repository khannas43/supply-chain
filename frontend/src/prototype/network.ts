// The supply network for the pilot: a supplier, the plants it supplies and the products those plants make. REPRESENTATIVE: invented for the pilot and
// labelled so on every screen ("Representative network (pilot data pending)"). The client's real plants, products, contracts and volumes are inputs the
// pilot is waiting for (BR-27, BR-30). The record shapes follow the Design Document: a licensed supplier edge, an inferred one, and a hidden one.
//
// An edge is shown, inferred or unlicensed. These three states are a PILOT DEMONSTRATION of the licence mechanism: every edge here is invented, so none is
// ever labelled "Licensed"; its basis reads "Representative". Only shown and inferred edges are drawn; an inferred edge is dashed and labelled "Inferred"
// and is never described as licensed. An unlicensed edge is never drawn, named or counted: the page says only that some links are not shown.
export type EdgeBasis = 'shown' | 'inferred' | 'unlicensed'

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
  { id: 'P4', name: 'Plant West', country: 'Belgium' },
  { id: 'P5', name: 'Plant Harbour', country: 'Netherlands' },
  { id: 'P6', name: 'Plant Valley', country: 'Sweden' },
  { id: 'P7', name: 'Plant Ridge', country: 'Czechia' },
  { id: 'P8', name: 'Plant Lakeside', country: 'Italy' },
]
export const PRODUCTS: Product[] = [
  { id: 'R1', name: 'Carbide inserts' },
  { id: 'R2', name: 'Tungsten rod' },
  { id: 'R3', name: 'Mill products' },
  { id: 'R4', name: 'Wear parts' },
  { id: 'R5', name: 'Drill bits' },
  { id: 'R6', name: 'Welding electrodes' },
  { id: 'R7', name: 'Heavy alloy' },
  { id: 'R8', name: 'Powder grades' },
]

const SRC_NET = 'Supply network, pilot sample (Representative)'
const SRC_CLIENT = 'Client plant and product register (Representative)'
const edge = (id: string, from: string, to: string, kind: Edge['kind'], basis: EdgeBasis, asOf = '2026-11-20'): Edge => ({
  id, from, to, kind, basis, asOf,
  source: basis === 'inferred' ? 'Inferred from shared shipping lanes (no licensed source)' : kind === 'makes' ? SRC_CLIENT : SRC_NET,
  licence: basis === 'shown' ? (kind === 'makes' ? 'Representative: client data to be supplied, shown to the client' : 'Representative: no source licensed yet, licence to be confirmed') : basis === 'inferred' ? 'None: inferred, not licensed' : 'Not licensed for display',
})

// supplier > plant links (which suppliers feed which plants), invented; some inferred, some not licensed
const SUPPLIES: [string, string, EdgeBasis][] = [
  ['A', 'P1', 'shown'], ['A', 'P2', 'inferred'],
  ['B', 'P1', 'shown'], ['B', 'P3', 'unlicensed'],
  ['C', 'P2', 'shown'],
  ['D', 'P1', 'shown'], ['D', 'P2', 'shown'], ['D', 'P3', 'unlicensed'],
  ['E', 'P3', 'shown'], ['F', 'P1', 'shown'], ['G', 'P1', 'shown'], ['G', 'P2', 'inferred'],
  ['H', 'P3', 'shown'], ['I', 'P2', 'shown'], ['J', 'P3', 'inferred'], ['K', 'P2', 'shown'],
  ['L', 'P1', 'shown'], ['L', 'P3', 'shown'], ['M', 'P2', 'shown'], ['N', 'P3', 'inferred'],
  // the second set of plants (invented). Suppliers A, B and E are left as they were, so the earlier pilot figures do not move.
  ['C', 'P4', 'shown'], ['C', 'P5', 'inferred'], ['D', 'P4', 'shown'], ['G', 'P4', 'shown'],
  ['F', 'P5', 'shown'], ['L', 'P5', 'shown'],
  ['H', 'P6', 'shown'], ['K', 'P6', 'unlicensed'],
  ['I', 'P7', 'shown'], ['K', 'P7', 'shown'], ['M', 'P7', 'shown'],
  ['L', 'P8', 'shown'],
]
// plant > product links (the client's own register)
const MAKES: [string, string][] = [['P1', 'R1'], ['P1', 'R2'], ['P2', 'R1'], ['P2', 'R3'], ['P3', 'R2'], ['P3', 'R3'], ['P4', 'R1'], ['P4', 'R4'], ['P5', 'R4'], ['P5', 'R5'], ['P6', 'R5'], ['P6', 'R6'], ['P7', 'R7'], ['P8', 'R8']]

export const EDGES: Edge[] = [
  ...SUPPLIES.map(([s, p, b]) => edge(`${s}>${p}`, s, p, 'supplies', b)),
  ...MAKES.map(([p, r]) => edge(`${p}>${r}`, p, r, 'makes', 'shown')),
]

/** Contract volume (t a year) from each supplier to each plant, as the client would give it: invented, and some not supplied. */
export const VOLUME_T: Record<string, number | null> = {
  'A>P1': 300, 'B>P1': 900, 'B>P3': null, 'C>P2': 250, 'D>P1': 400, 'D>P2': 350, 'E>P3': 500, 'F>P1': 200, 'G>P1': 600, 'H>P3': 150, 'I>P2': null, 'K>P2': 180, 'L>P1': 450, 'L>P3': 300, 'M>P2': 220,
  'C>P4': 260, 'D>P4': 180, 'G>P4': 420, 'F>P5': 210, 'L>P5': 380, 'H>P6': 160, 'I>P7': null, 'K>P7': 140, 'M>P7': 300, 'L>P8': 350,
}
/** Stock held at each plant (t): not supplied for Plant East. */
export const INVENTORY_T: Record<string, number | null> = { P1: 120, P2: 80, P3: null, P4: 90, P5: 60, P6: null, P7: 45, P8: 70 }
/** Demand for each product (t a year): not supplied for Mill products. */
export const DEMAND_T: Record<string, number | null> = { R1: 900, R2: 700, R3: null, R4: 600, R5: 450, R6: null, R7: 500, R8: 380 }

export interface NetworkView {
  centre: string
  plants: Plant[]
  products: Product[]
  /** The edges that may be shown: the shown and the inferred ones. */
  edges: Edge[]
  /** True when at least one link exists that the licence does not allow us to show. Never a number, never a name. */
  someHidden: boolean
}
/** The bounded view for one supplier: two steps out (plants, then products), shown and inferred links only. */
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
