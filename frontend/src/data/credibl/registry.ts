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
    for (const a of A) for (const b of A) { try { const n = regionNames.of(a + b); if (n && n !== a + b && !byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), a + b) } catch { /* not a region */ } }
  }
  return byName.get(name.toLowerCase()) ?? null
}

/** The registry record that is the same company or site as a client supplier, or null. */
export function registryMatch(supplier: { name: string; country: string }, assets: RegistryAsset[] = registryAssets()): RegistryAsset | null {
  const code = countryCode(supplier.country)
  const want = normaliseName(supplier.name)
  if (!code || !want) return null
  return assets.find((a) => a.country === code && (normaliseName(a.name) === want || (a.operator ? normaliseName(a.operator.name) === want : false))) ?? null
}
