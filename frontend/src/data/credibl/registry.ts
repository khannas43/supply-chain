// C-05 producer and asset registry: real records read by the supplier from company filings. A client supplier is linked to a registry record only on a
// genuine match: the same country and the same name (the asset's or its operator's), ignoring legal suffixes. Anything less shows "No registry match".
import { type CFigure, type Envelope, sample } from './envelope'

interface Party { name: string; [k: string]: unknown }
export interface RegistryAsset { site_id: string; name: string; country: string; asset_type: string; operator: Party | null; owner?: Party | null; owners?: Party[]; capacity: CFigure; location: CFigure; [k: string]: unknown }

let cached: RegistryAsset[] | null = null
export const registryAssets = () => (cached ??= (sample('c05-01-list-assets') as Envelope<RegistryAsset[]>).data)

const SUFFIX = /\b(ltd|limited|llc|inc|corp|corporation|co|company|group|sa|s a|ag|plc|gmbh|llp|the|and|of)\b/g
export const normaliseName = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim()

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
let byName: Map<string, string> | null = null
/** ISO code for an English country name, built from the region names the browser knows. */
export function countryCode(name: string): string | null {
  if (!byName) {
    byName = new Map()
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    // the browser still names some retired codes (for example VD, the old Viet Nam code, is also "Vietnam"): they must never win over the current code
    const RETIRED = new Set(['AN', 'BU', 'CS', 'DD', 'FX', 'NT', 'SU', 'TP', 'VD', 'YD', 'YU', 'ZR'])
    for (const a of A) for (const b of A) { if (RETIRED.has(a + b)) continue; try { const n = regionNames.of(a + b); if (n && n !== a + b && !byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), a + b) } catch { /* not a region */ } }
  }
  const n = name.toLowerCase().trim()
  return byName.get(n) ?? ALIAS[n] ?? null
}
// names people use that the browser's region list spells another way (for example it writes Myanmar as "Myanmar (Burma)")
const ALIAS: Record<string, string> = { myanmar: 'MM', burma: 'MM', 'czech republic': 'CZ', czechia: 'CZ', turkey: 'TR', turkiye: 'TR', 'ivory coast': 'CI', swaziland: 'SZ', 'republic of korea': 'KR', 'korea, south': 'KR', 'united states of america': 'US', usa: 'US', uk: 'GB' }

/** The registry record that is the same company or site as a client supplier, or null. */
export function registryMatch(supplier: { name: string; country: string }, assets: RegistryAsset[] = registryAssets()): RegistryAsset | null {
  const code = countryCode(supplier.country)
  const want = normaliseName(supplier.name)
  if (!code || !want) return null
  return assets.find((a) => a.country === code && (normaliseName(a.name) === want || (a.operator ? normaliseName(a.operator.name) === want : false))) ?? null
}

// ---- the ownership chain: owner > operator > site ----
export interface ChainParty {
  name: string
  /** The registry's own text scale (for example high, medium), shown as a word with no colour. Null when the registry gives none. */
  confidence: string | null
  asOf: string | null
  /** Owner only: the share held, as the supplier's text ("1.00"), or null with its reason. */
  share: CFigure | null
  evidence: { issuer: string; title: string; location: string | null } | null
  note: string | null
}
interface RawParty { name: string; confidence?: string | null; as_of?: string | null; share?: CFigure & { note?: string }; evidence?: { issuer: string; title: string; location?: string }; note?: string }
const party = (p: RawParty | null | undefined): ChainParty | null => p ? { name: p.name, confidence: p.confidence ?? null, asOf: p.as_of ?? null, share: p.share ?? null, evidence: p.evidence ? { issuer: p.evidence.issuer, title: p.evidence.title, location: p.evidence.location ?? null } : null, note: p.note ?? null } : null

export interface Chain {
  siteId: string
  site: string
  country: string
  assetType: string
  owner: ChainParty | null
  /** More than one owner is listed in full; the first is the largest holder the registry names. */
  owners: ChainParty[]
  operator: ChainParty | null
  capacity: CFigure
  location: CFigure
  mineLife: CFigure | null
  completeness: { status: string; missing: string[] }
}
export function chainOf(a: RegistryAsset): Chain {
  const raw = a as unknown as { owner?: RawParty | null; owners?: RawParty[]; operator?: RawParty | null; mine_life_years?: CFigure; completeness?: { status: string; missing: string[] } }
  const owners = (raw.owners ?? (raw.owner ? [raw.owner] : [])).map(party).filter((p): p is ChainParty => p != null)
  return { siteId: a.site_id, site: a.name, country: a.country, assetType: a.asset_type, owner: owners[0] ?? null, owners, operator: party(raw.operator), capacity: a.capacity, location: a.location, mineLife: raw.mine_life_years ?? null, completeness: raw.completeness ?? { status: 'unknown', missing: [] } }
}

/** A location the registry gives as an object (lat, lon, precision) is shown as text; null stays null. */
export function locationText(f: CFigure): string | null {
  const v = f.value as unknown
  if (v == null) return null
  if (typeof v === 'object') { const o = v as { lat: string; lon: string; precision?: string }; return `${Number(o.lat).toFixed(2)}, ${Number(o.lon).toFixed(2)}${o.precision ? ` (${o.precision.replace(/_/g, ' ')})` : ''}` }
  return String(v)
}

/** How much of the registry sample is filled in, counted from the records: never typed in. */
export function registryStats() {
  const all = registryAssets()
  const chains = all.map(chainOf)
  return { sites: chains.length, capacity: chains.filter((c) => c.capacity.value != null).length, location: chains.filter((c) => c.location.value != null).length, complete: chains.filter((c) => c.completeness.status === 'complete').length }
}
