// The supply network as one graph, for the explorer (screen 20). Pure code, no React: the screen, the CSV and the tests all read this.
//
// WHAT IS REAL AND WHAT IS INVENTED
//   real      producer sites and their owners (C-05 sample records, read at run time: no name is written in code), country share and rating (C-02, C-07),
//             trade corridors (C-03, derived_only). Each carries its own source, as-of date and licence.
//   invented  suppliers (the pilot candidates), plants, products and every supply and make link. Labelled "Representative" everywhere. An invented link is never
//             called Licensed. The shown / inferred / not-licensed states (network.ts) are a pilot demonstration of the licence mechanism.
//   context   "same country" links join a producer site, a country and a supplier. They are context, never a supply relationship, and never carry ownership.
//
// RULES THAT HOLD HERE
//   - A candidate supplier is linked to a registry site only on a genuine match (registry.ts registryMatch: same country and same name). Never forced.
//   - Ownership is never invented for a candidate supplier: it comes only from a genuine match.
//   - A link the licence does not allow is not in this graph at all: it is not drawn, named or counted (network.ts keeps it, this file drops it).
//   - A corridor exists only for a C-03 row the sample holds (US imports of APT, China imports of concentrate), and only between countries already in the graph.
import { type CFigure, type SourceBlock } from '../data/credibl/envelope'
import { countryShares } from '../data/credibl/supply'
import { allPartners, countryName, productLabel } from '../data/credibl/trade'
import { crediblWord } from '../data/credibl/store'
import { STANDALONE } from '../api/standalone'
import { registryAssets, registryMatch, countryCode, type RegistryAsset } from '../data/credibl/registry'
import { riskFor } from '../data/credibl/risk'
import { SUPPLIERS, CHINA_DEP, ratingOf, type Rating } from './data'
import { DEMAND_T, EDGES, INVENTORY_T, PLANTS, PRODUCTS, VOLUME_T } from './network'

export type NodeKind = 'owner' | 'site' | 'country' | 'supplier' | 'plant' | 'product'
export type LinkKind = 'owns' | 'registry' | 'supplies' | 'makes' | 'located' | 'corridor'
/** real = a real sample record; representative = invented; inferred = worked out, not licensed; derived = C-03 derived_only; context = same country only. */
export type BasisKey = 'real' | 'representative' | 'inferred' | 'derived' | 'context'
export type Layer = 'upstream' | 'suppliers' | 'plants' | 'countries' | 'corridors'

export const BASIS_LABEL: Record<BasisKey, string> = { real: 'Sample', representative: 'Representative', inferred: 'Inferred', derived: 'Derived', context: 'Same country' }
export const KIND_LABEL: Record<NodeKind, string> = { owner: 'Owner', site: 'Producer site', country: 'Country', supplier: 'Supplier', plant: 'Plant', product: 'Product' }
export const LINK_LABEL: Record<LinkKind, string> = { owns: 'owns', registry: 'registry match', supplies: 'supplies', makes: 'makes', located: 'same country', corridor: 'trade corridor' }
/** Left to right. The country band sits between the producer sites and the suppliers. */
export const TIER: Record<NodeKind, number> = { owner: 0, site: 1, country: 2, supplier: 3, plant: 4, product: 5 }
export const TIER_NAME: Record<NodeKind, string> = { owner: 'Owners', site: 'Producer sites', country: 'Countries', supplier: 'Suppliers', plant: 'Plants', product: 'Products' }
export const LAYER_OF: Record<NodeKind, Layer> = { owner: 'upstream', site: 'upstream', supplier: 'suppliers', plant: 'plants', product: 'plants', country: 'countries' }
export const LINK_LAYER: Record<LinkKind, Layer> = { owns: 'upstream', registry: 'upstream', supplies: 'suppliers', makes: 'plants', located: 'countries', corridor: 'corridors' }
export const LAYERS: { id: Layer; label: string }[] = [
  { id: 'upstream', label: 'Upstream (producers and owners)' }, { id: 'suppliers', label: 'Suppliers' }, { id: 'plants', label: 'Plants and products' },
  { id: 'countries', label: 'Countries' }, { id: 'corridors', label: 'Trade corridors' },
]

export const NOT_SUPPLIED = 'Not supplied'
export const REPRESENTATIVE_SOURCE = 'Supply network, pilot sample (Representative)'

export interface GNode {
  id: string; kind: NodeKind; name: string
  /** ISO code of the country this node is in, or null when it is not recorded. */
  country: string | null
  basis: BasisKey
  source: string; asOf: string | null; licence: string; confidence: string
  /** The id the rest of the prototype uses (supplier id, plant id, product id, registry site id, country code), or null for an owner. */
  ref: string | null
  /** A figure that sets the node's size. null = not supplied: never read as zero. */
  shareOfSupply: number | null
  contractVolumeT: number | null
  registry?: RegistryAsset
  /** The registry owner record, read from the sample, for an owner node. */
  owner?: { name: string; source: SourceBlock | null; asOf: string | null; confidence: string | null; share: CFigure | null }
  /** A candidate supplier that genuinely matches a registry site. */
  matchedSite?: string
  /** A country's C-02 share of world mine production, as the supplier sent it. */
  shareFigure?: CFigure | null
}
export interface GLink {
  id: string; kind: LinkKind; from: string; to: string; basis: BasisKey
  source: string; asOf: string | null; licence: string; confidence: string
  /** Invented. The CSV and the panel say so on every row. */
  representative: boolean
  /** The inferred states of the licence demonstration. */
  inferred: boolean
  validity: string
  /** The figures a C-03 corridor rests on (derived tonnes and share). */
  figures?: { tungstenT: CFigure; share: CFigure; product: string; importer: string; year: number }
  note?: string
}
export interface Graph {
  nodes: GNode[]; links: GLink[]
  byId: Record<string, GNode>
  /** True when a link exists that the licence does not allow us to show. Never a number, never a name. */
  someHidden: boolean
  /** Which withheld links touch which nodes, so the page can say "some links are not shown" for the part in view. Never a count, never a name. */
  hiddenAt: Set<string>
  coverage: string
  corridorsLeftOut: number
}

export const nid = { owner: (n: string) => `own:${n}`, site: (id: string) => `site:${id}`, supplier: (id: string) => `sup:${id}`, plant: (id: string) => `plant:${id}`, product: (id: string) => `prod:${id}`, country: (c: string) => `ctry:${c}` }

const num = (v: string | null | undefined) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)

interface RawOwner { name: string; as_of?: string | null; confidence?: string | null; source?: SourceBlock | null; share?: CFigure | null }

/** The C-02 production share of each country in the 2025 sample (a fraction of world mine production), or null with the figure the supplier gave. */
function c02Shares(): Record<string, CFigure> {
  return countryShares()
}

/** The graph for the suppliers the supplier master holds right now. */
export function buildGraph(): Graph {
  const nodes: GNode[] = []; const links: GLink[] = []
  const byId: Record<string, GNode> = {}
  const add = (n: GNode) => { if (!byId[n.id]) { byId[n.id] = n; nodes.push(n) } return byId[n.id] }
  const hiddenAt = new Set<string>()

  // ---- invented: suppliers, plants, products, supply and make links ----
  const shown = EDGES.filter((e) => e.basis !== 'unlicensed')
  const supplyVol: Record<string, number> = {}; let supplyTotal = 0
  for (const e of shown.filter((x) => x.kind === 'supplies')) { const v = VOLUME_T[e.id]; if (v != null) { supplyVol[e.from] = (supplyVol[e.from] ?? 0) + v; supplyTotal += v } }
  const plantIn: Record<string, number> = {}
  for (const e of shown.filter((x) => x.kind === 'supplies')) { const v = VOLUME_T[e.id]; if (v != null) plantIn[e.to] = (plantIn[e.to] ?? 0) + v }
  const demandTotal = Object.values(DEMAND_T).reduce<number>((a, b) => a + (b ?? 0), 0)
  const hasVolume = (id: string) => shown.some((e) => e.kind === 'supplies' && e.from === id && VOLUME_T[e.id] != null)
  const hasInbound = (id: string) => shown.some((e) => e.kind === 'supplies' && e.to === id && VOLUME_T[e.id] != null)
  const rep = (id: string, kind: NodeKind, name: string, country: string | null, ref: string, extra: Partial<GNode>) =>
    add({ id, kind, name, country, basis: 'representative', source: REPRESENTATIVE_SOURCE, asOf: '2026-11-20', licence: 'Representative: invented for the pilot, no licence applies', confidence: 'Low: representative', ref, shareOfSupply: null, contractVolumeT: null, ...extra })

  for (const s of SUPPLIERS) {
    rep(nid.supplier(s.id), 'supplier', s.name, countryCode(s.country), s.id, {
      contractVolumeT: hasVolume(s.id) ? supplyVol[s.id] : null,
      shareOfSupply: hasVolume(s.id) && supplyTotal > 0 ? (supplyVol[s.id] / supplyTotal) * 100 : null,
    })
  }
  for (const p of PLANTS) {
    rep(nid.plant(p.id), 'plant', p.name, countryCode(p.country), p.id, {
      contractVolumeT: hasInbound(p.id) ? plantIn[p.id] : null,
      shareOfSupply: hasInbound(p.id) && supplyTotal > 0 ? (plantIn[p.id] / supplyTotal) * 100 : null,
    })
  }
  for (const r of PRODUCTS) {
    const d = DEMAND_T[r.id] ?? null
    rep(nid.product(r.id), 'product', r.name, null, r.id, { contractVolumeT: d, shareOfSupply: d != null && demandTotal > 0 ? (d / demandTotal) * 100 : null })
  }
  void INVENTORY_T
  for (const e of EDGES) {
    const kind: LinkKind = e.kind
    const from = kind === 'supplies' ? nid.supplier(e.from) : nid.plant(e.from)
    const to = kind === 'supplies' ? nid.plant(e.to) : nid.product(e.to)
    if (!byId[from] || !byId[to]) continue // a supplier the master no longer holds
    if (e.basis === 'unlicensed') { hiddenAt.add(from); hiddenAt.add(to); continue } // never drawn, named or counted
    links.push({
      id: e.id, kind, from, to, basis: e.basis === 'inferred' ? 'inferred' : 'representative', source: e.source, asOf: e.asOf, licence: e.licence,
      confidence: e.basis === 'inferred' ? 'Low: inferred, not licensed' : 'Low: representative', representative: e.basis !== 'inferred', inferred: e.basis === 'inferred', validity: NOT_SUPPLIED,
    })
  }

  // ---- real: producer sites and owners (C-05 sample), read at run time ----
  const owners = new Map<string, GNode>()
  for (const a of registryAssets()) {
    const raw = a as unknown as { owner?: RawOwner | null; owners?: RawOwner[]; completeness?: { status: string } }
    const own = (raw.owners ?? (raw.owner ? [raw.owner] : []))[0] ?? null
    const site = add({
      id: nid.site(a.site_id), kind: 'site', name: a.name, country: a.country, basis: 'real', ref: a.site_id, registry: a,
      source: 'C-05 producer and asset registry (sample)', asOf: own?.as_of ?? a.capacity?.source?.as_of ?? a.location?.source?.as_of ?? null,
      licence: a.capacity?.source ? `${a.capacity.source.licence} · display class ${a.capacity.source.display}` : 'Not given', confidence: a.capacity?.confidence ?? 'Not scaled',
      shareOfSupply: null, contractVolumeT: num(a.capacity?.value),
    })
    if (own) {
      const key = own.name
      let o = owners.get(key)
      if (!o) {
        o = add({
          id: nid.owner(key), kind: 'owner', name: own.name, country: null, basis: 'real', ref: null,
          source: own.source ? `${own.source.name} (C-05 sample)` : 'C-05 producer and asset registry (sample)', asOf: own.as_of ?? null,
          licence: own.source ? `${own.source.licence} · display class ${own.source.display}` : 'Not given', confidence: own.confidence ?? 'Not scaled',
          shareOfSupply: null, contractVolumeT: null, owner: { name: own.name, source: own.source ?? null, asOf: own.as_of ?? null, confidence: own.confidence ?? null, share: own.share ?? null },
        })
        owners.set(key, o)
      }
      links.push({
        id: `own>${site.id}`, kind: 'owns', from: o.id, to: site.id, basis: 'real', source: o.source, asOf: own.as_of ?? null, licence: o.licence, confidence: own.confidence ?? 'Not scaled',
        representative: false, inferred: false, validity: NOT_SUPPLIED,
      })
    }
  }
  // a candidate supplier is linked to a registry site only on a genuine match
  for (const s of SUPPLIERS) {
    const m = registryMatch(s)
    const sup = byId[nid.supplier(s.id)]
    const site = m ? byId[nid.site(m.site_id)] : null
    if (!sup || !site) continue
    sup.matchedSite = site.id
    links.push({
      id: `reg>${site.id}>${sup.id}`, kind: 'registry', from: site.id, to: sup.id, basis: 'real', source: 'C-05 registry, genuine match', asOf: site.asOf, licence: site.licence,
      confidence: 'Matched on country and name', representative: false, inferred: false, validity: NOT_SUPPLIED, note: 'The same country and the same name as the registry site or its operator.',
    })
  }

  // ---- real: countries (C-02 share, C-07 rating), for every country a producer site or a supplier is in ----
  const shares = c02Shares()
  const codes = new Set<string>()
  for (const n of nodes) if ((n.kind === 'site' || n.kind === 'supplier') && n.country) codes.add(n.country)
  for (const code of [...codes].sort()) {
    const sh = shares[code]
    add({
      id: nid.country(code), kind: 'country', name: countryName(code), country: code, basis: 'real', ref: code,
      source: sh?.source?.name ?? 'C-02 country supply (sample)', asOf: sh?.source?.as_of ?? null, licence: sh?.source ? `${sh.source.licence} · display class ${sh.source.display}` : 'Not given',
      shareFigure: sh ?? null, confidence: sh?.confidence ?? 'Not scaled', shareOfSupply: sh ? (num(sh.value) == null ? null : num(sh.value)! * 100) : null, contractVolumeT: null,
    })
  }
  for (const n of nodes) {
    if ((n.kind !== 'site' && n.kind !== 'supplier') || !n.country) continue
    const c = byId[nid.country(n.country)]
    if (!c) continue
    links.push({
      id: `in>${n.id}`, kind: 'located', from: n.id, to: c.id, basis: 'context', source: 'Same country (context only)', asOf: null, licence: 'No licence applies: context, not a source',
      confidence: 'Not a supply relationship', representative: n.basis === 'representative', inferred: false, validity: NOT_SUPPLIED,
      note: 'Both are in the same country. This says nothing about who supplies whom or who owns what.',
    })
  }

  // ---- real: trade corridors, only from the C-03 rows the sample holds, only between countries already in the graph ----
  let leftOut = 0
  for (const p of allPartners()) {
    const importer = byId[nid.country(p.country)]
    for (const row of p.rows) {
      const exporter = row.partner ? byId[nid.country(row.partner)] : null
      if (!importer || !exporter) { leftOut += 1; continue }
      const src = row.tungsten_t.source
      links.push({
        id: `cor>${exporter.ref}>${importer.ref}>${p.product}`, kind: 'corridor', from: exporter.id, to: importer.id, basis: 'derived',
        source: `${src?.name ?? 'UN Comtrade'}, derived by the data supplier (C-03)`, asOf: String(p.year), licence: src ? `${src.licence} · display class ${src.display}` : 'derived_only',
        confidence: row.tungsten_t.confidence ?? 'Not scaled', representative: false, inferred: false, validity: NOT_SUPPLIED,
        figures: { tungstenT: row.tungsten_t, share: row.share, product: p.product, importer: p.country, year: p.year },
        note: `${productLabel(p.product)} imports by ${countryName(p.country)}, ${p.year}.`,
      })
    }
  }
  const lists = allPartners()
  const years = [...new Set(lists.map((p) => p.year))].sort().join(' and ')
  const coverage = STANDALONE
    ? 'Trade corridors cover only two C-03 flows in the sample: US imports of APT and China imports of concentrate, both 2025. Nothing is extrapolated to other countries or products.'
    : `Trade corridors come from the C-03 partner lists (${crediblWord('C-03')}): ${lists.length} import list${lists.length === 1 ? '' : 's'}${years ? `, ${years}` : ''}. A line is drawn only between two countries already in the graph. Nothing is extrapolated to other countries or products.`
  return { nodes, links, byId, someHidden: hiddenAt.size > 0, hiddenAt, coverage, corridorsLeftOut: leftOut }
}

// ---- ratings ----
/** The C-07 rating of the country a node is in: green, amber, red, insufficient, or unknown when the sample has no row for it. */
export function ratingFor(code: string | null): Rating {
  if (!code) return 'unknown'
  const r = riskFor(code)
  if (!r) return 'unknown'
  return r.raw == null ? 'insufficient' : ratingOf(r.raw)
}
export const nodeRating = (n: GNode): Rating => (n.kind === 'owner' || n.kind === 'product' ? 'unknown' : ratingFor(n.country))

// ---- the paths used by focus mode: supply relationships only (never "same country" context, never a corridor) ----
const SUPPLY_LINK: LinkKind[] = ['owns', 'registry', 'supplies', 'makes']
export function neighbours(g: Graph, id: string, via: LinkKind[] | 'all' = 'all'): { up: string[]; down: string[] } {
  const up: string[] = []; const down: string[] = []
  for (const l of g.links) {
    if (via !== 'all' && !via.includes(l.kind)) continue
    if (l.kind === 'corridor') continue
    if (l.to === id) up.push(l.from)
    if (l.from === id) down.push(l.to)
  }
  return { up, down }
}
/** Everything upstream and downstream of a node over supply relationships. A node with none has an empty path. */
export function pathOf(g: Graph, id: string): { up: Set<string>; down: Set<string> } {
  const walk = (dir: 'up' | 'down') => {
    const seen = new Set<string>(); const q = [id]
    while (q.length) {
      const x = q.pop()!
      const n = neighbours(g, x, SUPPLY_LINK)[dir]
      for (const y of n) if (!seen.has(y) && y !== id) { seen.add(y); q.push(y) }
    }
    return seen
  }
  return { up: walk('up'), down: walk('down') }
}

// ---- the view: layers, depth, node cap, filters ----
export interface ViewState {
  supplier: string
  layers: Record<Layer, boolean>
  depth: 1 | 2 | 3
  whole: boolean
  cap: number
  tiers: Record<NodeKind, boolean>
  country: string
  rating: string
  basis: string
  colourBy: 'rating' | 'basis' | 'exposure'
  sizeBy: 'share' | 'volume' | 'none'
  /** A ready-made view: the highlight and the badges it adds. */
  preset: '' | 'china' | 'single' | 'risk'
}
export const NODE_CAP = 100
export const DEFAULT_LAYERS: Record<Layer, boolean> = { upstream: true, suppliers: true, plants: true, countries: true, corridors: false }
export const defaultView = (): ViewState => ({
  supplier: 'B', layers: { ...DEFAULT_LAYERS }, depth: 2, whole: false, cap: NODE_CAP,
  tiers: { owner: true, site: true, country: true, supplier: true, plant: true, product: true }, country: '', rating: '', basis: '',
  colourBy: 'rating', sizeBy: 'share', preset: '',
})

export interface Shown { nodes: GNode[]; links: GLink[]; totalNodes: number; capped: boolean; depthOf: Record<string, number>; hiddenNote: boolean }

/** Which way a link may be followed when the view is cut to a depth. Supply and make links run downstream only (a supplier is not "near" its sibling suppliers);
 *  an ownership or registry link is followed back to the producer; a same-country link joins a country to what is in it, both ways; a corridor both ways. */
function follows(l: GLink, id: string): string | null {
  switch (l.kind) {
    case 'supplies': case 'makes': return l.from === id ? l.to : null
    case 'owns': return l.to === id ? l.from : null
    case 'registry': return l.to === id ? l.from : null
    default: return l.from === id ? l.to : l.to === id ? l.from : null
  }
}
/** Breadth-first from the chosen supplier, out to `depth` steps. */
function within(g: Graph, from: string, depth: number, linkOk: (l: GLink) => boolean): Record<string, number> {
  const d: Record<string, number> = { [from]: 0 }; let frontier = [from]
  for (let i = 1; i <= depth; i++) {
    const next: string[] = []
    for (const id of frontier) for (const l of g.links) {
      if (!linkOk(l)) continue
      const other = follows(l, id)
      if (other && d[other] == null) { d[other] = i; next.push(other) }
    }
    frontier = next
  }
  return d
}

export function shownView(g: Graph, v: ViewState): Shown {
  const layerOn = (l: Layer) => (l === 'corridors' ? v.layers.corridors && v.layers.countries : v.layers[l])
  const nodeOn = (n: GNode) => layerOn(LAYER_OF[n.kind]) && v.tiers[n.kind]
  const linkOn = (l: GLink) => layerOn(LINK_LAYER[l.kind]) && nodeOn(g.byId[l.from]) && nodeOn(g.byId[l.to])
  const start = nid.supplier(v.supplier)
  const depthOf = g.byId[start] ? within(g, start, v.whole ? 99 : v.depth, linkOn) : {}
  let nodes = g.nodes.filter((n) => nodeOn(n) && (v.whole || depthOf[n.id] != null || n.id === start))
  // filters remove what does not match (the chosen supplier always stays, so there is something to anchor on)
  // the basis filter reads a box's own basis (real or representative); "inferred" keeps the boxes at the ends of an inferred link
  const inferredEnds = new Set(g.links.filter((l) => l.inferred).flatMap((l) => [l.from, l.to]))
  const basisOk = (n: GNode) => !v.basis || (v.basis === 'inferred' ? inferredEnds.has(n.id) : n.basis === v.basis)
  nodes = nodes.filter((n) => n.id === start || ((!v.country || n.country === v.country) && (!v.rating || nodeRating(n) === v.rating) && basisOk(n)))
  const total = nodes.length
  // the cap keeps the nearest nodes first; the page says how many it left out
  const rank = (n: GNode) => (n.id === start ? -1 : depthOf[n.id] ?? 50)
  const capped = total > v.cap
  if (capped) nodes = [...nodes].sort((a, b) => rank(a) - rank(b) || TIER[a.kind] - TIER[b.kind] || a.name.localeCompare(b.name)).slice(0, v.cap)
  const ids = new Set(nodes.map((n) => n.id))
  const links = g.links.filter((l) => linkOn(l) && ids.has(l.from) && ids.has(l.to))
  const hiddenNote = g.someHidden && nodes.some((n) => g.hiddenAt.has(n.id))
  return { nodes, links, totalNodes: total, capped, depthOf, hiddenNote }
}

// ---- layout: fixed tiers, left to right; nodes ordered by their neighbours so links stay short and do not tangle ----
export const COL_W = 270; export const NODE_W = 200; export const ROW_H = 84
export interface Placed { id: string; x: number; y: number; w: number; h: number; col: number }
export function heightOf(step: number) { return 54 + step * 4 }

export function layout(nodes: GNode[], links: GLink[], sizeStep: (n: GNode) => number, extra: (n: GNode) => number = () => 0): { placed: Record<string, Placed>; columns: NodeKind[]; rows: Record<string, number> } {
  const kinds = (Object.keys(TIER) as NodeKind[]).sort((a, b) => TIER[a] - TIER[b]).filter((k) => nodes.some((n) => n.kind === k))
  const col: Record<string, GNode[]> = Object.fromEntries(kinds.map((k) => [k, nodes.filter((n) => n.kind === k).sort((a, b) => a.name.localeCompare(b.name))]))
  const pos: Record<string, number> = {}
  const reindex = () => kinds.forEach((k) => col[k].forEach((n, i) => { pos[n.id] = i }))
  reindex()
  const adj = (id: string, among: Set<string>) => links.filter((l) => l.kind !== 'corridor' && (l.from === id || l.to === id)).map((l) => (l.from === id ? l.to : l.from)).filter((o) => among.has(o))
  const sweep = (order: NodeKind[]) => {
    for (let i = 1; i < order.length; i++) {
      const prev = new Set(col[order[i - 1]].map((n) => n.id))
      const score = (n: GNode) => { const a = adj(n.id, prev); return a.length ? a.reduce((s, x) => s + pos[x], 0) / a.length : Infinity }
      col[order[i]] = [...col[order[i]]].map((n, k) => ({ n, s: score(n), k })).sort((a, b) => (a.s === b.s ? a.k - b.k : a.s - b.s)).map((x) => x.n)
      col[order[i]].forEach((n, j) => { pos[n.id] = j })
    }
  }
  sweep(kinds); sweep([...kinds].reverse()); sweep(kinds)
  const maxRows = Math.max(1, ...kinds.map((k) => col[k].length))
  const placed: Record<string, Placed> = {}; const rows: Record<string, number> = {}
  kinds.forEach((k, ci) => {
    const off = ((maxRows - col[k].length) * ROW_H) / 2
    col[k].forEach((n, i) => {
      const h = heightOf(sizeStep(n)) + extra(n); const cy = off + i * ROW_H + ROW_H / 2
      placed[n.id] = { id: n.id, x: ci * COL_W, y: cy - h / 2, w: NODE_W, h, col: ci }
      rows[n.id] = i
    })
  })
  return { placed, columns: kinds, rows }
}

// ---- the figures other code needs ----
/** Dependence on China, the same values the Stress test uses (representative). */
export const chinaDependence = (supplierRef: string): number | null => (supplierRef in CHINA_DEP ? CHINA_DEP[supplierRef] : null)

/** Products that, over the links drawn, depend on exactly one supplier. Withheld links are not in the graph, so they are not counted. */
export function singleSourceProducts(g: Graph): { product: string; supplier: string }[] {
  const out: { product: string; supplier: string }[] = []
  for (const n of g.nodes.filter((x) => x.kind === 'product')) {
    const plants = g.links.filter((l) => l.kind === 'makes' && l.to === n.id).map((l) => l.from)
    const sups = new Set(g.links.filter((l) => l.kind === 'supplies' && plants.includes(l.to)).map((l) => l.from))
    if (sups.size === 1) out.push({ product: n.id, supplier: [...sups][0] })
  }
  return out
}

// ---- the ready-made views ----
export interface PresetResult { highlight: Set<string>; badges: Record<string, string>; title: string; explain: string; rows: { label: string; text: string }[] }

/** Exposure to China, from the dependence values the Stress test uses (representative): a supplier is exposed by its share of feed that depends on China, a plant by the
 *  suppliers feeding it, a product by the plants making it. A supplier whose volume is not supplied is flagged with its dependence only, never with a zero tonnage. */
export function chinaView(g: Graph): PresetResult {
  const highlight = new Set<string>(); const badges: Record<string, string> = {}; const rows: PresetResult['rows'] = []
  const sups = g.nodes.filter((n) => n.kind === 'supplier' && n.ref != null && (chinaDependence(n.ref) ?? 0) > 0)
  const viaPlant: Record<string, number | null> = {}
  for (const sp of sups) {
    const dep = chinaDependence(sp.ref!)!
    highlight.add(sp.id)
    badges[sp.id] = `China ${Math.round(dep * 100)}%`
    for (const l of g.links.filter((x) => x.kind === 'supplies' && x.from === sp.id)) {
      highlight.add(l.to)
      const vol = VOLUME_T[`${sp.ref}>${g.byId[l.to].ref}`] ?? null
      viaPlant[l.to] = vol == null ? (viaPlant[l.to] ?? null) : (viaPlant[l.to] ?? 0) + vol * dep
      for (const m of g.links.filter((x) => x.kind === 'makes' && x.from === l.to)) highlight.add(m.to)
    }
  }
  for (const [pid, t] of Object.entries(viaPlant)) badges[pid] = t == null ? 'China-fed, volume not supplied' : `${Math.round(t)} t a year via China`
  const ranked = sups.map((sp) => ({ sp, dep: chinaDependence(sp.ref!)!, vol: sp.contractVolumeT })).sort((a, b) => b.dep - a.dep || a.sp.name.localeCompare(b.sp.name))
  for (const x of ranked) rows.push({ label: x.sp.name, text: `${Math.round(x.dep * 100)}% dependent on China${x.vol == null ? ', contract volume not supplied' : `, ${x.vol.toLocaleString('en-GB')} t a year`}` })
  return { highlight, badges, title: 'Exposure to China', rows, explain: 'Dependence on China is the representative share of each supplier\u2019s feed or processing that depends on China, the same values the Stress test uses. It is exposure, not a predicted interruption.' }
}

/** Products that depend on exactly one supplier over the links drawn, with that supplier and the plants between. */
export function singleSourceView(g: Graph): PresetResult {
  const highlight = new Set<string>(); const badges: Record<string, string> = {}; const rows: PresetResult['rows'] = []
  for (const { product, supplier } of singleSourceProducts(g)) {
    highlight.add(product); highlight.add(supplier); badges[product] = 'Single source'
    for (const l of g.links.filter((x) => x.kind === 'makes' && x.to === product)) { highlight.add(l.from); for (const sl of g.links.filter((x) => x.kind === 'supplies' && x.to === l.from)) highlight.add(sl.from) }
    rows.push({ label: g.byId[product].name, text: `only supplier: ${g.byId[supplier].name}` })
  }
  return { highlight, badges, title: 'Single-source products', rows, explain: 'A product is single-source when every plant that makes it is fed by the same one supplier, over the links drawn. Links that are not shown are not counted.' }
}

/** The country in the graph with the highest C-07 score, with the suppliers in it and everything downstream of them. Countries with no score are left out, not read as low. */
export function riskView(g: Graph, numbers: boolean): PresetResult {
  const highlight = new Set<string>(); const badges: Record<string, string> = {}; const rows: PresetResult['rows'] = []
  const scored = g.nodes.filter((n) => n.kind === 'country' && n.ref).map((n) => ({ n, raw: riskFor(n.ref)?.raw ?? null })).filter((x): x is { n: GNode; raw: number } => x.raw != null)
    .sort((a, b) => b.raw - a.raw || a.n.name.localeCompare(b.n.name))
  const top = scored[0]
  if (!top) return { highlight, badges, title: 'Highest-risk country', rows: [{ label: 'No country has a score', text: 'The C-07 sample gives no score for any country in this network.' }], explain: '' }
  highlight.add(top.n.id); badges[top.n.id] = `Highest risk: ${RATING_TEXT[ratingOf(top.raw)]}`
  for (const x of g.nodes.filter((n) => (n.kind === 'supplier' || n.kind === 'site') && n.country === top.n.ref)) {
    highlight.add(x.id)
    const p = pathOf(g, x.id); p.down.forEach((d) => highlight.add(d)); p.up.forEach((u) => highlight.add(u))
  }
  rows.push({ label: top.n.name, text: `${RATING_TEXT[ratingOf(top.raw)]}${numbers ? ` (${top.raw.toFixed(1)})` : ''}, highest of ${scored.length} scored countries in the network` })
  const unscored = g.nodes.filter((n) => n.kind === 'country').length - scored.length
  if (unscored > 0) rows.push({ label: 'Not scored', text: `${unscored} countr${unscored === 1 ? 'y has' : 'ies have'} no C-07 score in the sample and ${unscored === 1 ? 'is' : 'are'} not ranked` })
  return { highlight, badges, title: 'Highest-risk country', rows, explain: 'Ranked by the supplier\u2019s C-07 country score (1 = most favourable). China\u2019s score is understated because its export controls are not in the score yet.' }
}
const RATING_TEXT: Record<Rating, string> = { green: 'Green', amber: 'Amber', red: 'Red', unknown: 'No rating', insufficient: 'Insufficient data' }

// ---- export ----
export const CSV_COLUMNS = ['from', 'from_type', 'to', 'to_type', 'link', 'basis', 'source', 'as_of', 'licence', 'confidence', 'valid', 'representative', 'simulated', 'credit'] as const
const cell = (v: string) => `"${v.replace(/"/g, '""')}"`
export interface CsvResult { csv: string; rows: number; withheld: number }
/** The links on screen as CSV: basis, source, as-of date, licence, confidence, validity, and a Representative and a Simulated flag on every row. A link whose licence
 *  does not allow export is left out and counted in `withheld` (the page says so); a link the licence does not allow us to show is not in the graph, so it is not here. */
/** creditOf: the credit lines the Credibl data behind a link asks for (D-01), joined; empty for a link that rests on none. */
export function linksCsv(g: Graph, links: GLink[], exportable: (l: GLink) => boolean, onSimulatedPath: (l: GLink) => boolean, creditOf: (l: GLink) => string = () => ''): CsvResult {
  const ok = links.filter(exportable)
  const lines = [CSV_COLUMNS.join(','), ...ok.map((l) => {
    const a = g.byId[l.from]; const b = g.byId[l.to]
    return [a.name, KIND_LABEL[a.kind], b.name, KIND_LABEL[b.kind], LINK_LABEL[l.kind], l.inferred ? 'Inferred' : BASIS_LABEL[l.basis], l.source, l.asOf ?? NOT_SUPPLIED, l.licence, l.confidence, l.validity,
      l.representative ? 'Representative' : 'No', onSimulatedPath(l) ? 'Simulated' : 'No', creditOf(l)].map(cell).join(',')
  })]
  return { csv: lines.join('\n') + '\n', rows: ok.length, withheld: links.length - ok.length }
}
