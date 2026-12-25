// C-09 entities and sanctions screening: the stored company list, our own suppliers' screening and matches, and the flag each supplier shows.
// Sanctions stay a flag, never a removal. A match is never confirmed by name alone (the server applies that rule; this file only shows its result).
// The demo builds have no C-09 and never call the network: everything here is empty there, and the screens keep their stand-in values.
import { useSyncExternalStore } from 'react'
import { api } from '../../api/client'
import { STANDALONE } from '../../api/standalone'
import { SUPPLIERS } from '../../prototype/data'
import { recordOf } from '../../prototype/master'
import { C, answersAt, answersWhere, crediblPresent, type StoredAnswer } from './store'

export type Status = 'no_match' | 'possible_match' | 'listed' | 'not_screened' | 'cleared'
export type C09Flag = 'clear' | 'needs_check' | 'listed' | 'not_screened' | 'cleared'
export type MatchState = 'confirmed_identifier' | 'needs_review' | 'confirmed_by_person' | 'rejected'

export interface Hit {
  list_id: string; authority?: string; listed_name_text?: { text: string }; match_basis?: string; match_score?: string; decision?: string; counts?: boolean
  kinds?: string[]; measures?: { kind: string; measure_text?: { text: string } }[]; listed_on?: string | null; ends_on?: string | null; entry_url?: string | null; designation_key?: string
}
export interface Screening {
  status: Status; coverage?: string; hits?: Hit[]; listed_kinds?: string[]; sources?: string[]; lists_missing?: string[]
  not_screened_reason?: string | null; stale?: boolean; ownership_screening?: string
}
export interface Identifier { scheme: string; value: string; status?: string; checked?: string }
export interface Entity {
  entity_id: string; name: string; country: string; kind?: string; register_status?: string; identifiers?: Identifier[]
  roles?: { role: string; site_id: string }[]; screening: Screening
}
export interface Match {
  id: number; supplier_id: string; entity_id: string; entity_name: string; entity_country: string | null; state: MatchState; basis: string | null; score: string | null
  screening: Screening; dataset_version: string | null; checked_by: string; checked_at: string; decided_by: string | null; decided_at: string | null; reason: string | null; site_ids: string[]
}
interface SavedScreening { screening: Screening; dataset_version: string | null; checked_by: string; checked_at: string }
export interface HitReview { id: number; entity_id: string; designation_key: string; list_id: string | null; state: 'confirmed_by_person' | 'rejected'; reason: string; decided_by: string; decided_role: string | null; decided_at: string; dataset_version: string | null }
interface View { matches: Match[]; screenings: Record<string, SavedScreening>; hit_reviews?: HitReview[] }

// ---- the three lists and the stored companies ----
export const LISTS = ['us_csl', 'uk_sanctions_list', 'eu_fsf'] as const
export const LIST_NAME: Record<string, string> = { us_csl: 'US CSL', uk_sanctions_list: 'UK', eu_fsf: 'EU FSF' }
/** Said on every click of Check with Credibl. */
export const CHECK_NOTICE = 'Supplier names and identifiers are sent to Credibl.'
export const FIXED_NOTE = 'Ownership chains, people and addresses are not screened.'
export const STATUS_WORD: Record<Status, string> = { no_match: 'No match', possible_match: 'Possible match', listed: 'Listed', not_screened: 'Not screened', cleared: 'Checked: not the listed party' }
export const FLAG_WORD: Record<C09Flag, string> = { clear: 'No match', needs_check: 'Needs a check', listed: 'Listed', not_screened: 'Not screened', cleared: 'Checked: not the listed party' }
export const STATE_WORD: Record<MatchState, string> = { confirmed_identifier: 'Confirmed by identifier', needs_review: 'Needs review', confirmed_by_person: 'Confirmed by a person', rejected: 'Rejected' }
export const NOT_SCREENED_REASON: Record<string, string> = {
  replay_no_saved_answer: 'This is a saved sample answer and it holds no result for this supplier',
  no_name_or_identifier: 'There is no Latin-letter name or identifier to check',
  non_latin_name: 'Only names in Latin letters are scored. Send the English name where you have it',
  list_unavailable: 'A list was not available when this was checked',
}
export const reasonText = (r: string | null | undefined) => (r ? NOT_SCREENED_REASON[r] ?? r.replace(/_/g, ' ') : 'No reason given')

/** True when stored C-09 answers reached this browser. False in the demo builds and until C-09 is switched on. */
export const c09Present = () => !STANDALONE && crediblPresent('c09')
/** True once the company records themselves are held: before that, "no company" would be a guess. */
export const entitiesLoaded = () => c09Present() && listAnswers().length > 0

const listAnswers = () => answersAt(`${C}/entities`)
const newest = (rows: StoredAnswer[]) => [...rows].sort((a, b) => (b.fetched_at ?? '').localeCompare(a.fetched_at ?? ''))[0]

/** Every stored company by id (the list is stored once per question, so the same company can come from several answers). */
export function entities(): Entity[] {
  const byId = new Map<string, Entity>()
  const rows = answersWhere((p) => p === `${C}/entities` || p.startsWith(`${C}/entities/`))
  for (const a of rows) for (const e of (Array.isArray(a.data) ? a.data : [a.data]) as Entity[]) if (e && e.entity_id) byId.set(e.entity_id, e)
  return [...byId.values()]
}
export const entityById = (id: string): Entity | null => entities().find((e) => e.entity_id === id) ?? null

export const datasetVersion = (): string | null => { const a = newest(listAnswers()); return a ? (a.dataset_version ?? (a.meta as { dataset_version?: string } | undefined)?.dataset_version ?? null) : null }
export const registryInput = (): string | null => { const a = newest(listAnswers()); return ((a?.meta as { inputs?: Record<string, string> } | undefined)?.inputs ?? {}).c05_registry ?? null }

export interface ListChecked { id: string; label: string; name: string; releaseDate: string | null; credit: string | null; stale: boolean }
/** The three lists with the date of the release each was checked against and the credit line to show. */
export function listsChecked(): ListChecked[] {
  const a = newest(listAnswers())
  const sources = ((a?.meta as { sources?: { id: string; name?: string; latest_release_date?: string | null; attribution?: string | null; stale?: boolean }[] } | undefined)?.sources) ?? []
  return LISTS.map((id) => sources.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s)
    .map((s) => ({ id: s.id, label: LIST_NAME[s.id], name: s.name ?? LIST_NAME[s.id], releaseDate: s.latest_release_date ?? null, credit: s.attribution ?? null, stale: !!s.stale }))
}

/** The companies behind a site, with each one's role there (C-09 roles; the shares come from C-05). */
export const companiesOfSite = (siteId: string): { entity: Entity; roles: string[] }[] =>
  entities().flatMap((e) => { const roles = (e.roles ?? []).filter((r) => r.site_id === siteId).map((r) => r.role); return roles.length ? [{ entity: e, roles }] : [] })

// ---- our suppliers' matches and screenings ----
interface State { matches: Match[]; screenings: Record<string, SavedScreening>; hitReviews: HitReview[] }
let state: State = { matches: [], screenings: {}, hitReviews: [] }
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useC09 = () => useSyncExternalStore(subscribe, () => state)

export const matchesOf = (supplierId: string): Match[] => state.matches.filter((m) => m.supplier_id === supplierId)
export const pendingMatches = (): Match[] => state.matches.filter((m) => m.state === 'needs_review')
export const hitReviewOf = (entityId: string, key: string): HitReview | null => state.hitReviews.find((h) => h.entity_id === entityId && h.designation_key === key) ?? null

/** What Credibl says about a company stays as Credibl gave it (`credibl`, and every list entry in `hits`). `status` is what the screens flag after a person's decision:
 * a confirmed list entry reads Listed (red); when every waiting entry is cleared it reads "Checked: not the listed party" (not red); otherwise Credibl's own result. Never a removal. */
export function effectiveScreening(entityId: string, fallback?: Screening): Screening & { credibl: Status; reviews: HitReview[] } {
  const base = entityById(entityId)?.screening ?? fallback ?? { status: 'not_screened' as Status, hits: [] }
  const reviews = state.hitReviews.filter((h) => h.entity_id === entityId)
  if (!reviews.length || base.status === 'not_screened') return { ...base, credibl: base.status, reviews }
  const waiting = (base.hits ?? []).filter((h) => h.decision === 'needs_review' && !reviews.some((r) => r.designation_key === h.designation_key))
  const status: Status = reviews.some((r) => r.state === 'confirmed_by_person') ? 'listed' : base.status === 'possible_match' && !waiting.length ? 'cleared' : base.status
  return { ...base, status, credibl: base.status, reviews }
}
/** The possible matches on Credibl's own companies that are still waiting for a person (today one tungsten company). */
export function waitingHits(): { entity: Entity; hit: Hit }[] {
  return entities().flatMap((e) => (e.screening.hits ?? []).filter((h) => h.decision === 'needs_review' && h.designation_key && !hitReviewOf(e.entity_id, h.designation_key)).map((hit) => ({ entity: e, hit })))
}
export function decidedHits(): { entity: Entity; hit: Hit; review: HitReview }[] {
  return state.hitReviews.flatMap((review) => { const entity = entityById(review.entity_id); const hit = entity?.screening.hits?.find((h) => h.designation_key === review.designation_key); return entity && hit ? [{ entity, hit, review }] : [] })
}

const RANK: Record<Status, number> = { not_screened: 0, no_match: 1, cleared: 1, possible_match: 2, listed: 3 }

export interface SupplierScreeningView {
  status: Status
  /** Where the result comes from: the name we sent, a confirmed company, or both. */
  basis: string[]
  hits: (Hit & { from: string })[]
  coverage: string | null
  reason: string | null
  datasetVersion: string | null
  checkedAt: string | null
  checkedBy: string | null
  pending: Match[]
  confirmed: Match[]
  rejected: Match[]
}

/** What C-09 says about one of our suppliers, or null when it was never checked. The worst result of the name we sent and the confirmed companies counts; a company waiting for review can raise it to Possible, never lower it. */
export function screeningOf(supplierId: string): SupplierScreeningView | null {
  const own = state.screenings[supplierId]
  const ms = matchesOf(supplierId)
  if (!own && !ms.length) return null
  const confirmed = ms.filter((m) => m.state === 'confirmed_identifier' || m.state === 'confirmed_by_person')
  const pending = ms.filter((m) => m.state === 'needs_review')
  const parts: { status: Status; from: string; hits: Hit[] }[] = []
  if (own) parts.push({ status: own.screening.status, from: 'the name and identifiers you sent', hits: own.screening.hits ?? [] })
  for (const m of confirmed) { const s = effectiveScreening(m.entity_id, m.screening); parts.push({ status: s.status, from: m.entity_name, hits: s.hits ?? [] }) }
  for (const m of pending) { const s = effectiveScreening(m.entity_id, m.screening); if (s.status === 'possible_match' || s.status === 'listed') parts.push({ status: 'possible_match', from: `${m.entity_name} (waiting for review)`, hits: s.hits ?? [] }) }
  const status = parts.reduce<Status>((w, p) => (RANK[p.status] > RANK[w] ? p.status : w), 'not_screened')
  return {
    status,
    basis: [...new Set(parts.map((p) => p.from))],
    hits: parts.flatMap((p) => p.hits.map((h) => ({ ...h, from: p.from }))),
    coverage: own?.screening.coverage ?? null,
    reason: own?.screening.not_screened_reason ?? null,
    datasetVersion: own?.dataset_version ?? ms[0]?.dataset_version ?? null,
    checkedAt: own?.checked_at ?? ms[0]?.checked_at ?? null,
    checkedBy: own?.checked_by ?? ms[0]?.checked_by ?? null,
    pending, confirmed, rejected: ms.filter((m) => m.state === 'rejected'),
  }
}

export const flagOf = (status: Status): C09Flag => (status === 'listed' ? 'listed' : status === 'possible_match' ? 'needs_check' : status === 'cleared' ? 'cleared' : status === 'no_match' ? 'clear' : 'not_screened')

/** The registry site a supplier is linked to by a confirmed match (an equal identifier, or a person), or null. Never by name alone. */
export function confirmedSite(supplierId: string): string | null {
  for (const m of matchesOf(supplierId)) {
    if (m.state !== 'confirmed_identifier' && m.state !== 'confirmed_by_person') continue
    const sites = m.site_ids.length ? m.site_ids : (entityById(m.entity_id)?.roles ?? []).map((r) => r.site_id)
    if (sites.length) return [...sites].sort()[0]
  }
  return null
}

/** A registry site found by an identifier we already hold (LEI or registration number) against the stored companies. No call to Credibl, no name sent. */
export function identifierSite(supplierId: string): string | null {
  if (!c09Present()) return null
  let rec: { lei: string; regNo: string }
  try { rec = recordOf(supplierId) } catch { return null }
  const norm = (v: string) => v.replace(/\s+/g, '').toUpperCase()
  const lei = norm(rec.lei ?? ''), reg = norm(rec.regNo ?? '')
  if (!lei && !reg) return null
  for (const e of entities()) {
    const held = (e.identifiers ?? []).map((i) => ({ scheme: i.scheme.toLowerCase(), value: norm(i.value) }))
    if ((lei && held.some((h) => h.scheme === 'lei' && h.value === lei)) || (reg && held.some((h) => h.scheme !== 'lei' && h.value === reg))) {
      const sites = (e.roles ?? []).map((r) => r.site_id).sort()
      if (sites.length) return sites[0]
    }
  }
  return null
}

/** Put each checked supplier's flag on the supplier. A supplier that was never checked keeps its stand-in value. */
export function applyC09() {
  for (const s of SUPPLIERS) {
    const r = screeningOf(s.id)
    if (r) s.c09Flag = flagOf(r.status)
    else delete s.c09Flag
  }
}

function set(v: View) {
  state = { matches: v.matches ?? [], screenings: v.screenings ?? {}, hitReviews: v.hit_reviews ?? [] }
  applyC09()
  listeners.forEach((l) => l())
}

/** C-09 answers arrived after first paint: refresh the flags on our suppliers and tell every screen that reads C-09. */
export function notifyC09() { state = { ...state }; applyC09(); listeners.forEach((l) => l()) }

export async function refreshC09(): Promise<void> {
  if (STANDALONE) return
  try { set(await api.get<View>('/c09/matches')) } catch { /* not signed in, or the server does not have C-09: nothing is shown */ }
}

export interface CheckItem { id: string; name: string; country?: string; lei?: string; registration?: string }
/** Send these suppliers' names and identifiers to Credibl (1 to 100 at a time). The server refuses any role but the three that may check. */
export async function checkWithCredibl(items: CheckItem[]): Promise<void> {
  set(await api.post<View>('/c09/check', { suppliers: items }))
}
export async function decideHit(entityId: string, designationKey: string, decision: 'confirm' | 'reject' | 'reopen', reason: string): Promise<void> {
  set(await api.post<View>('/c09/hits/decision', { entity_id: entityId, designation_key: designationKey, decision, reason }))
}
export async function decideMatch(id: number, decision: 'confirm' | 'reject' | 'reopen', reason: string): Promise<void> {
  await api.post(`/c09/matches/${id}/decision`, { decision, reason })
  await refreshC09()
}

/** What an issued pack records for a supplier: its C-09 result, the dataset it came from, and each match decision (who, when, why). Undefined when the supplier was never checked. */
export interface PackScreening { result: string; datasetVersion: string | null; checkedAt: string | null; matches: { entity: string; state: string; by: string | null; at: string | null; reason: string | null }[]; line: string }
export function packScreening(supplierId: string): PackScreening | undefined {
  const r = screeningOf(supplierId)
  if (!r) return undefined
  const matches = [...r.confirmed, ...r.pending, ...r.rejected].map((m) => ({ entity: m.entity_name, state: STATE_WORD[m.state], by: m.decided_by, at: m.decided_at, reason: m.reason }))
  const line = [`C-09: ${STATUS_WORD[r.status]}`, r.datasetVersion ? `dataset ${r.datasetVersion}` : null,
    ...matches.map((m) => `${m.entity}: ${m.state.toLowerCase()}${m.by ? ` (${m.by}, ${(m.at ?? '').slice(0, 10)})` : ''}`)].filter(Boolean).join('; ')
  return { result: STATUS_WORD[r.status], datasetVersion: r.datasetVersion, checkedAt: r.checkedAt, matches, line }
}

/** The newest registry version number published by Credibl (C-05 publications), or null when none is stored or it is not available. */
export function registryVersion(): number | null {
  const rows = answersAt(`${C}/publications`).flatMap((a) => (Array.isArray(a.data) ? a.data : []) as { number?: number | string; revoked_on?: string | null }[])
  const nums = rows.filter((r) => !r.revoked_on && r.number != null && /^\d+$/.test(String(r.number))).map((r) => Number(r.number))
  return nums.length ? Math.max(...nums) : null
}

/** Test and demo hook: put the state back to empty. */
export function resetC09() { state = { matches: [], screenings: {}, hitReviews: [] }; applyC09(); listeners.forEach((l) => l()) }
