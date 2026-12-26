// Credibl's own tungsten producers: one record per operating company of the sites in C-05, built from Credibl answers only.
// Nothing is invented: a figure Credibl does not give stays missing with Credibl's reason; there is no quote, no qualification and no logistics rating.
// Company and identifiers come from C-09, the producer band from C-07, the site hazard from C-12 and the export-control line from C-08.
import { onCrediblHydrated } from './store'
import { type RegistryAsset, normaliseName, producerSites, registryAssets } from './registry'
import { companiesOfSite, effectiveScreening, flagOf, type C09Flag, type Entity } from './c09'
import { producerScore } from './risk'
import { siteHazards } from './extras'
import { aptForm } from './convert'
import { missingText } from './envelope'
import { stageFromSource, type Stage } from '../stage'
import { SUPPLIER_BY_ID, ratingOf, type AssetType, type Rating, type Supplier } from '../../prototype/data'
import { STANDALONE } from '../../api/standalone'

export const PRODUCER_PREFIX = 'cr-'
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
export const countryLabel = (code: string): string => { try { return regionNames.of(code) ?? code } catch { return code } }

export interface CrediblProducer {
  id: string
  company: string
  /** ISO code of the first site; a company with sites in two countries lists both in `countries`. */
  country: string
  countries: string[]
  sites: RegistryAsset[]
  stages: string[]
}

const slug = (s: string) => normaliseName(s).replace(/\s+/g, '-')
const stageOf = (a: RegistryAsset): string | null => { const v = (a.stage as { value?: string } | undefined)?.value; return v ? (stageFromSource(v) ?? v.replace(/_/g, ' ')) : null }

/** The operating companies of the C-05 sites. A site with no operator named is listed under its own name, so no site is left out. */
export function crediblProducers(): CrediblProducer[] {
  if (STANDALONE) return []
  let assets: RegistryAsset[] = []
  try { assets = registryAssets() } catch { return [] }
  const by = new Map<string, CrediblProducer>()
  for (const a of assets) {
    const name = a.operator?.name ?? a.name
    const key = slug(name)
    const cur = by.get(key) ?? { id: `${PRODUCER_PREFIX}${key}`, company: name, country: a.country, countries: [], sites: [], stages: [] }
    cur.sites.push(a)
    if (!cur.countries.includes(a.country)) cur.countries.push(a.country)
    const st = stageOf(a); if (st && !cur.stages.includes(st)) cur.stages.push(st)
    by.set(key, cur)
  }
  return [...by.values()].sort((a, b) => a.company.localeCompare(b.company))
}

export const producerById = (id: string): CrediblProducer | null => crediblProducers().find((p) => p.id === id) ?? null
export const isCrediblProducer = (id: string) => id.startsWith(PRODUCER_PREFIX)

/** The C-09 company record for a producer's operator, when C-09 is stored. */
export function operatorEntity(p: CrediblProducer): Entity | null {
  for (const a of p.sites) {
    const hit = companiesOfSite(a.site_id).find((c) => c.roles.includes('operator'))
    if (hit) return hit.entity
  }
  return null
}
export function sanctionsOf(p: CrediblProducer): { flag: C09Flag; entity: Entity | null } {
  const e = operatorEntity(p)
  return e ? { flag: flagOf(effectiveScreening(e.entity_id).status), entity: e } : { flag: 'not_screened', entity: null }
}

const WORST: Record<Rating, number> = { unknown: -1, insufficient: -1, green: 0, amber: 1, red: 2 }
/** The producer band for a company: the worst of its sites' C-07 producer scores, with that score's own confidence. Null when C-07 holds no sample for any site. */
export function bandOf(p: CrediblProducer) {
  let worst: { rating: Rating; score: NonNullable<ReturnType<typeof producerScore>>; siteId: string } | null = null
  for (const a of p.sites) {
    const score = producerScore(a.site_id)
    if (!score) continue
    const rating: Rating = score.raw == null ? 'insufficient' : ratingOf(score.raw)
    if (!worst || WORST[rating] > WORST[worst.rating]) worst = { rating, score, siteId: a.site_id }
  }
  return worst
}

const LEVEL_ORDER = ['very_low', 'low', 'medium', 'high']
/** The highest C-12 hazard across a company's sites (null while C-12 is not stored or holds no level). */
export function topHazard(p: CrediblProducer) {
  let top: { site: string; label: string; level: string; word: string } | null = null
  for (const a of p.sites) {
    const h = siteHazards(a.site_id)
    if (!h?.highest) continue
    if (!top || LEVEL_ORDER.indexOf(h.highest.level!) > LEVEL_ORDER.indexOf(top.level)) top = { site: a.name, label: h.highest.label, level: h.highest.level!, word: h.highest.levelWord }
  }
  return top
}

export interface ProducerSiteCapacity { siteId: string; name: string; wo3: number | null; apt: number | null; reason: string | null }
export interface ProducerCapacity { sites: ProducerSiteCapacity[]; aptTotal: number | null; factor: number; working: string }
/** Credibl gives capacity in t WO3 a year. The comparison counts APT-equivalent, so each figure is divided by the C-01 content of APT (0.885, the minimum specification). A missing figure stays null with Credibl's own reason: it is never 0. */
export function producerCapacity(p: CrediblProducer): ProducerCapacity {
  const factor = Number(aptForm().contentText)
  const sites = p.sites.map((a) => {
    const raw = a.capacity.value
    const wo3 = raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw)
    return { siteId: a.site_id, name: a.name, wo3, apt: wo3 == null ? null : wo3 / factor, reason: wo3 == null ? missingText(a.capacity.missing_reason) : null }
  })
  const known = sites.filter((x) => x.apt != null)
  return { sites, aptTotal: known.length ? known.reduce((n, x) => n + x.apt!, 0) : null, factor, working: `converted at the ${aptForm().contentText} minimum (Credibl C-01)` }
}

const ASSET: Record<string, AssetType> = { mine: 'Mine', refinery: 'Refinery' }
/** A comparable record for a Credibl producer. It carries nothing of its own beyond what Credibl says: no quote, no scores, no qualification. */
function asSupplier(p: CrediblProducer): Supplier {
  const first = p.sites[0]
  return {
    id: p.id, name: p.company, country: countryLabel(p.country), fromCredibl: true,
    assetType: ASSET[first.asset_type] ?? 'Project',
    stage: ((stageOf(first) as Stage | null) ?? 'Producing'),
    capacityT: null, forms: [], qualification: 'unknown', sanctions: 'clear', rmi: 'unknown', quote: null, scores: {},
    // the C-09 result is read when asked for (it arrives after first paint)
    get c09Flag() { return sanctionsOf(p).flag },
  } as Supplier
}

/** Put every producer where the comparison looks suppliers up (SUPPLIER_BY_ID), but not in SUPPLIERS: the representative list and its counts stay as they are. */
export function ensureProducers(): CrediblProducer[] {
  const list = crediblProducers()
  const live = new Set(list.map((p) => p.id))
  for (const id of Object.keys(SUPPLIER_BY_ID)) if (isCrediblProducer(id) && !live.has(id)) { delete SUPPLIER_BY_ID[id]; producerSites.delete(id) }
  for (const p of list) {
    producerSites.set(p.id, p.sites[0].site_id)
    if (!SUPPLIER_BY_ID[p.id]) SUPPLIER_BY_ID[p.id] = asSupplier(p)
  }
  return list
}
onCrediblHydrated(ensureProducers)
