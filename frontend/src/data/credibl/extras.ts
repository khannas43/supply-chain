// C-12 site hazards, C-11 sea routes and C-08 export controls: stored Credibl answers read as evidence, never as a score.
// None of them feeds a C-07 band or a rank. Their methodologies are all "proposed" (Credibl's word), and the screens say so.
// A missing value is shown with its reason: no hazard level becomes "very low", no lane becomes "normal", no C-08 answer becomes "None in force".
// The demo builds have none of this and never call the network: every function here answers "not stored" there.
import { useSyncExternalStore } from 'react'
import { STANDALONE } from '../../api/standalone'
import { countryCode, registryMatch } from './registry'
import { C, answerOrNull, answersAt, crediblPresent, type StoredAnswer } from './store'

// ---- a small subscription, so the screens that show these answers redraw when they arrive after first paint ----
let tick = 0
const listeners = new Set<() => void>()
export function notifyExtras() { tick += 1; listeners.forEach((l) => l()) }
export function useExtras(): number {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => tick)
}

export const PROPOSED_NOTE = 'Credibl calls this method "proposed": it may change, and it never changes a rating or a rank.'
export const present = { c08: () => !STANDALONE && crediblPresent('c08'), c11: () => !STANDALONE && crediblPresent('c11'), c12: () => !STANDALONE && crediblPresent('c12') }

interface Src { id?: string; name?: string; as_of?: string | null; published_at?: string | null; release?: string | null }
interface Fig { value?: string | null; missing_reason?: string | null; source?: Src | null; stale?: boolean }
interface MetaSrc { id: string; name?: string; state?: string; stale?: boolean; latest_release?: string | null; latest_release_date?: string | null; checked_on?: string | null }
interface AnyMeta { dataset_version?: string | null; methodology_version?: string | null; on?: string; sources?: MetaSrc[]; degraded?: boolean }

const rows = <T,>(a: StoredAnswer | null): T[] => (a && Array.isArray((a as { data?: unknown }).data) ? ((a as { data: T[] }).data) : [])
const metaOf = (a: StoredAnswer | null): AnyMeta => ((a?.meta ?? {}) as AnyMeta)
const word = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const REASON_WORD: Record<string, string> = {
  insufficient_data: 'Not enough data', not_available: 'Not available', not_applicable: 'Not applicable', no_coordinates: 'No coordinates for this site',
  licence_restricted: 'Not shown under the licence',
}
export const reasonText = (r: string | null | undefined) => (r ? REASON_WORD[r] ?? word(r) : 'No reason given')

// ---- what Source health and the decision pack say about each product ----
export interface ExtraSource { id: string; name: string; release: string | null; releaseDate: string | null; stale: boolean; state: string; checkedOn: string | null }
export interface ExtraConnection { dataset: string; version: string; methodology: string | null; sources: ExtraSource[]; publishedOn: string | null; fetchedAt: string | null }
const PATH_OF = { c08: `${C}/export-controls/measures`, c11: `${C}/sea-routes/lanes`, c12: `${C}/site-hazards` } as const

/** The dataset version, methodology and sources a connected product answered with, or null when none is stored. */
export function connection(product: 'c08' | 'c11' | 'c12'): ExtraConnection | null {
  if (!present[product]()) return null
  const a = answerOrNull(PATH_OF[product])
  const m = metaOf(a)
  if (!a || !m.dataset_version) return null
  const sources = (m.sources ?? []).map((s) => ({ id: s.id, name: s.name ?? s.id, release: s.latest_release ?? null, releaseDate: s.latest_release_date ?? null, stale: !!s.stale || s.state === 'stale', state: s.state ?? (s.stale ? 'stale' : 'unknown'), checkedOn: s.checked_on ?? null }))
  return { dataset: m.dataset_version, version: m.dataset_version.split('@')[1] ?? m.dataset_version, methodology: m.methodology_version ?? null, sources,
    publishedOn: sources.map((s) => s.releaseDate).filter((d): d is string => !!d).sort().pop() ?? null, fetchedAt: a.fetched_at ?? null }
}

// ---- C-12: site hazards ----
export const HAZARDS: [string, string][] = [
  ['coastal_flood', 'Coastal flood'], ['earthquake', 'Earthquake'], ['extreme_heat', 'Extreme heat'], ['landslide', 'Landslide'], ['river_flood', 'River flood'],
  ['tropical_cyclone', 'Tropical cyclone'], ['tsunami', 'Tsunami'], ['urban_flood', 'Urban flood'], ['volcano', 'Volcano'], ['wildfire', 'Wildfire'], ['water_scarcity', 'Water scarcity'],
]
export const LEVELS = ['very_low', 'low', 'medium', 'high'] as const
export const LEVEL_WORD: Record<string, string> = { very_low: 'Very low', low: 'Low', medium: 'Medium', high: 'High' }
export interface HazardRow { id: string; label: string; level: string | null; levelWord: string; reason: string | null; source: string | null; date: string | null }
export interface SiteHazards { siteId: string; name: string; rows: HazardRow[]; highest: HazardRow | null; dataset: string | null; methodology: string | null }

/** The ten hazards and water scarcity for one registry site, from the stored C-12 answer. Null when C-12 holds no answer for the site. */
export function siteHazards(siteId: string | null | undefined): SiteHazards | null {
  if (!siteId || !present.c12()) return null
  const list = answerOrNull(`${C}/site-hazards`)
  const item = answerOrNull(`${C}/site-hazards/${siteId}`)
  const rec = rows<{ id: string; site?: { name?: string }; hazards?: Record<string, { area_level?: Fig }> }>(list).find((r) => r.id === siteId)
    ?? ((item && (item as { data?: unknown }).data && !Array.isArray((item as { data?: unknown }).data)) ? (item as unknown as { data: { id: string; site?: { name?: string }; hazards?: Record<string, { area_level?: Fig }> } }).data : null)
  if (!rec) return null
  const out: HazardRow[] = HAZARDS.map(([id, label]) => {
    const f = rec.hazards?.[id]?.area_level
    const level = f?.value && (LEVELS as readonly string[]).includes(f.value) ? f.value : null
    const src = f?.source
    return { id, label, level, levelWord: level ? LEVEL_WORD[level] : 'No level', reason: level ? null : (f ? reasonText(f.missing_reason ?? (f.value ? `unrecognised level ${f.value}` : null)) : 'Hazard missing from the answer'),
      source: src?.name ?? null, date: src?.as_of ?? src?.published_at ?? null }
  })
  const withLevel = out.filter((r) => r.level)
  const highest = withLevel.length ? withLevel.reduce((best, r) => ((LEVELS as readonly string[]).indexOf(r.level!) > (LEVELS as readonly string[]).indexOf(best.level!) ? r : best)) : null
  const m = metaOf(list)
  return { siteId, name: rec.site?.name ?? siteId, rows: out, highest, dataset: m.dataset_version ?? null, methodology: m.methodology_version ?? null }
}

/** The badge text and the hover text for a site's highest hazard. */
export function hazardBadge(h: SiteHazards): { text: string; title: string; level: string | null } {
  if (!h.highest) return { text: 'No hazard level', title: `${h.name}: Credibl gave no hazard level for this site (${h.rows[0]?.reason ?? 'no reason given'})`, level: null }
  const ties = h.rows.filter((r) => r.level === h.highest!.level).map((r) => r.label)
  return { text: `${h.highest.label}: ${h.highest.levelWord.toLowerCase()}`, title: `${h.name}: highest hazard level is ${h.highest.levelWord.toLowerCase()} (${ties.join(', ')})`, level: h.highest.level }
}

// ---- C-11: the main route of the lane from a country to a destination ----
export const STATUS_WORD: Record<string, string> = { severely_reduced: 'Severely reduced', reduced: 'Reduced', normal: 'Normal', elevated: 'Elevated' }
// "Worst" is the status furthest from normal traffic: severely reduced first, then reduced, then elevated.
const WORST_ORDER = ['severely_reduced', 'reduced', 'elevated', 'normal']
export type RouteView =
  | { kind: 'status'; status: string; word: string; chokepoint: string; week: string | null; lane: string; covered: number; total: number; dataset: string | null }
  | { kind: 'none'; text: string }

/** Ports and a few names people write in a delivery field, to a country code. A destination this cannot place is not guessed. */
const PORT_COUNTRY: Record<string, string> = { rotterdam: 'NL', amsterdam: 'NL', antwerp: 'BE', hamburg: 'DE', bremerhaven: 'DE', felixstowe: 'GB', southampton: 'GB', london: 'GB', 'le havre': 'FR', barcelona: 'ES', valencia: 'ES', genoa: 'IT', gdansk: 'PL', piraeus: 'GR' }
export function destinationCode(delivery: string, countryOf: (name: string) => string | null): string | null {
  const t = delivery.toLowerCase().replace(/\(.*?\)/g, ' ').trim()
  for (const [port, code] of Object.entries(PORT_COUNTRY)) if (t.includes(port)) return code
  const parts = t.split(/[,/;]| - /).map((x) => x.trim()).filter(Boolean)
  for (const part of parts.reverse()) { const c = countryOf(part); if (c) return c }
  return /^[a-z]{2}$/.test(t) ? t.toUpperCase() : null
}

interface Lane { id: string; origin: string; destination: string; routes?: { id: string; chokepoints?: { id: string; name: string; covered?: boolean; week?: string; status?: Fig }[] }[] }

export function routeFor(origin: string | null, destination: string | null): RouteView {
  if (!present.c11()) return { kind: 'none', text: 'No lane covered' }
  if (!origin || !destination) return { kind: 'none', text: 'No lane covered' }
  const lanes = rows<Lane>(answerOrNull(`${C}/sea-routes/lanes`))
  const lane = lanes.find((l) => l.origin === origin && l.destination === destination)
  if (!lane) return { kind: 'none', text: 'No lane covered' }
  const main = lane.routes?.[0]
  const cps = main?.chokepoints ?? []
  const known = cps.filter((c) => c.covered !== false && c.status?.value && c.status.value in STATUS_WORD)
  if (!known.length) return { kind: 'none', text: `Lane ${lane.id} has no chokepoint status this week${cps[0]?.status?.missing_reason ? ` (${reasonText(cps[0].status.missing_reason).toLowerCase()})` : ''}` }
  const worst = known.reduce((w, c) => (WORST_ORDER.indexOf(c.status!.value!) < WORST_ORDER.indexOf(w.status!.value!) ? c : w))
  return { kind: 'status', status: worst.status!.value!, word: STATUS_WORD[worst.status!.value!], chokepoint: worst.name, week: worst.week ?? null, lane: lane.id, covered: known.length, total: cps.length, dataset: metaOf(answerOrNull(`${C}/sea-routes/lanes`)).dataset_version ?? null }
}

export const routeText = (r: RouteView) => (r.kind === 'status' ? `${r.word} at ${r.chokepoint}${r.week ? ` (${r.week})` : ''}` : r.text)

// ---- C-08: export controls ----
export const KIND_WORD: Record<string, string> = { export_ban: 'Export ban', quota: 'Quota', licence_requirement: 'Licence requirement', allocation_order: 'Allocation order', other: 'Other' }
const KIND_ORDER = ['export_ban', 'quota', 'allocation_order', 'licence_requirement', 'other']
export const AUTHORITY_WORD: Record<string, string> = { cn_mofcom: 'MOFCOM (China)', cn_gacc: 'GACC (China customs)', us_bis: 'US BIS' }
export interface MeasureItem { item_id: string; form?: string | null; scope?: string; state_on?: string; description_text?: { text: string; basis?: string }[] }
export interface Measure {
  id: string; notice_id: string; measure_id: string; authority: string; issuer_country: string; kind: string; effective_from: string; ends_on: string | null
  destinations?: { countries?: string[]; scope?: string }; end_users?: { kinds?: string[]; scope?: string }; quantity?: unknown; items?: MeasureItem[]; other_items?: number
}
interface Notice { notice_id: string; authority: string; issuer_country: string; issued_on: string; documents?: { url?: string; role?: string }[]; title_text?: { text: string }[]; number_text?: { text: string }[] }

export const measures = (): Measure[] => (present.c08() ? rows<Measure>(answerOrNull(`${C}/export-controls/measures`)) : [])
export const notices = (): Notice[] => (present.c08() ? rows<Notice>(answerOrNull(`${C}/export-controls/notices`)) : [])
/** The day Credibl worked the answer out for ("on" in the answer), so "in force today" is the same for everyone who reads the same answer. */
export const asOfDay = (): string | null => metaOf(answerOrNull(`${C}/export-controls/measures`)).on ?? null

export function inForce(m: Measure, day: string | null): boolean {
  if (!day) return false
  if (m.effective_from > day || (m.ends_on != null && m.ends_on < day)) return false
  return !m.items?.length || m.items.some((i) => !i.state_on || i.state_on === 'in_force')
}
const scopeText = (m: Measure) => (m.destinations?.scope === 'only' && m.destinations.countries?.length ? `to ${m.destinations.countries.join(', ')} only` : 'to all destinations')

export type ExportView =
  | { kind: 'in_force'; measure: Measure; word: string; authority: string; since: string; scope: string; others: number; notice: string }
  | { kind: 'none'; text: string }
  | { kind: 'not_covered'; text: string }

/** Measures in force today that the authorities of this country issued. "Not covered" when Credibl holds no C-08 answer for the country: that is never "None in force". */
export function exportControl(country: string | null): ExportView {
  if (!present.c08() || !country) return { kind: 'not_covered', text: 'Not covered' }
  const all = measures()
  const covered = new Set([...all.map((m) => m.issuer_country), ...notices().map((n) => n.issuer_country)])
  if (!covered.has(country)) return { kind: 'not_covered', text: 'Not covered' }
  const day = asOfDay()
  if (!day) return { kind: 'not_covered', text: 'Not covered (the answer carries no date)' }
  const live = all.filter((m) => m.issuer_country === country && inForce(m, day))
  if (!live.length) return { kind: 'none', text: 'None in force' }
  // measures that reach every destination first, then the strictest kind
  const rank = (m: Measure) => (m.destinations?.scope === 'only' ? 100 : 0) + (KIND_ORDER.indexOf(m.kind) < 0 ? KIND_ORDER.length : KIND_ORDER.indexOf(m.kind))
  const top = [...live].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))[0]
  return { kind: 'in_force', measure: top, word: KIND_WORD[top.kind] ?? word(top.kind), authority: AUTHORITY_WORD[top.authority] ?? top.authority, since: top.effective_from, scope: scopeText(top), others: live.length - 1, notice: top.notice_id }
}
export const exportText = (v: ExportView) => (v.kind === 'in_force' ? `${v.word}, ${v.scope} (${v.authority}, from ${v.since})${v.others ? `; ${v.others} more in force` : ''}` : v.text)

export const noticeUrl = (noticeId: string): string | null => notices().find((n) => n.notice_id === noticeId)?.documents?.find((d) => d.url)?.url ?? null
export const noticeLabel = (noticeId: string): string => notices().find((n) => n.notice_id === noticeId)?.number_text?.[0]?.text ?? noticeId

/** Measures in force today from the authorities of one country, for the stress test's evidence panel. */
export const measuresInForce = (country: string): Measure[] => { const day = asOfDay(); return measures().filter((m) => m.issuer_country === country && inForce(m, day)) }
export const quantityText = (m: Measure): string => {
  const q = m.quantity as { value?: string | null; unit?: string | null; per?: string | null } | null | undefined
  return q && typeof q === 'object' && q.value ? `${q.value}${q.unit ? ` ${q.unit}` : ''}${q.per ? ` per ${q.per}` : ''}` : 'No quantity set'
}
export const formsText = (m: Measure): string => {
  const forms = [...new Set((m.items ?? []).map((i) => i.form).filter((f): f is string => !!f))]
  const n = (m.items?.length ?? 0) + (m.other_items ?? 0)
  return `${forms.length ? forms.join(', ') : 'forms not stated'}; ${m.items?.length ?? 0} item${(m.items?.length ?? 0) === 1 ? '' : 's'} listed${m.other_items ? ` of ${n}` : ''}`
}
export const endUsersText = (m: Measure): string => (m.end_users?.scope === 'only' && m.end_users.kinds?.length ? `only ${m.end_users.kinds.map((k) => k.replace(/_/g, ' ')).join(', ')}` : m.end_users?.scope === 'only' ? 'named end users only' : 'any end user')
export const datesText = (m: Measure): string => `from ${m.effective_from}${m.ends_on ? ` to ${m.ends_on}` : ', no end date stated'}`
export const destinationsText = (m: Measure): string => scopeText(m)

/** What the screens showed about each supplier considered, in words, so an issued pack can say what was shown (never re-read on Open). Empty for a product that is not stored. */
export function shownLines(suppliers: { id: string; name: string; country: string }[], delivery: string): Record<'C-08' | 'C-11' | 'C-12', string[]> {
  const out: Record<'C-08' | 'C-11' | 'C-12', string[]> = { 'C-08': [], 'C-11': [], 'C-12': [] }
  for (const s of suppliers) {
    const code = countryCode(s.country)
    if (present.c08()) out['C-08'].push(`${s.name} (${s.country}): ${exportText(exportControl(code))}`)
    if (present.c11()) out['C-11'].push(`${s.name} (${s.country}): ${routeText(routeFor(code, destinationCode(delivery, countryCode)))}`)
    if (present.c12()) {
      const site = registryMatch(s)
      const h = site ? siteHazards(site.site_id) : null
      out['C-12'].push(`${s.name}: ${site ? (h ? hazardBadge(h).text : `no hazard answer for ${site.site_id}`) : 'no registry site linked'}`)
    }
  }
  return out
}

export { answersAt }
