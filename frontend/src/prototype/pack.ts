import { bestChoice } from './best'
import { REPRESENTATIVE_SOURCE, isRepresentativeMetric } from './provenance'
import { isC07Derived } from './c07'
import { useSyncExternalStore } from 'react'
import { OFFLINE_PROTOTYPE, onRescope, enqueue, latest, loadLive, nextId, prepareWrite, registerStore, saveLive, syncStore, type OutboxItem } from './net'
import { ruleFor } from './licence'
import { isEmergingStage } from '../data/stage'
import { SANCTIONS_PRODUCT, standInLabel } from '../data/products'
import { aptContentStatement } from './reference'
import { joinParts } from '../data/text'
import { crediblStamp, type CrediblVersionStamp } from '../data/credibl/versions'
import { shownLines } from '../data/credibl/extras'
import { lossOf, lostCodes } from './feedloss'
import { getSettingsSnapshot } from './settings'
import { packEvents, type PackEvent } from './pilot'
import {
  CONFIG, DATA_BASIS_LABEL, DEFAULT_WEIGHTS, SANCTIONS_FLAG_LABEL, SANCTIONS_STAND_IN_NOTE, STATUS_LABEL, isSanctionsFlagged, sanctionsFlagOf, STAND_IN_NOTE, activeDataBasis, excludedByBasis, isStandIn, notAvailableLabel, undeliveredIn, withDataBasis, type DataBasis, type PriceUsed, confidenceOf, qualFor, DIMS, METRICS, PROFILES, SUPPLIER_BY_ID, compare, metricScore, metricStale, quoteOf, ratingOf, robustness, taxonomyVersionInForce, tradeoffSummary,
  type Dim, type PriceBasis, type Requirement, type Scenario,
} from './data'
import { packScreening, type PackScreening } from '../data/credibl/c09'
import { creditLines } from '../data/credibl/store'

// The decision pack as plain data, so an issued pack is a frozen snapshot that later quote or weighting changes cannot alter.
export interface PackSupplier { id: string; name: string; country: string; emerging: boolean; status: string; sanctions?: string; screening?: PackScreening; reasons: string[]; missing: string[]; total: number; indicative: boolean; coveragePct: number; confidence: string; priceBasis: string; unknownCosts?: string[] }
export interface PackRanked { rank: number; id: string; name: string; overall: number; dims: Record<Dim, number>; ratings: Record<Dim, string>; total: number; perTonneWo3: number | null; indicative: boolean; goods: number; freight: number; tariff: number; coveragePct: number; confidence: string; priceBasis: string; unknownCosts?: string[]; staleMetrics: number; costNote: string
  /** The WO3 content this supplier's per-tonne figure used and where it came from (its quote, the requirement, or the minimum specification). Absent on packs issued before this was recorded. */
  assay?: { pct: number; source: 'quote' | 'requirement' | 'minimum'; label: string } | null }
export interface PackDetail { name: string; country: string; metrics: { c07?: boolean; representative?: boolean; label: string; score: number | null; rating: string; source: string; asOf: string; licence: string; tier: string; exportable: boolean; stale: boolean; standIn?: string; notAvailable?: string }[] }
export interface PackData {
  generatedAt: string
  requirement: Requirement
  recommendation: { id: string; name: string; rationale: string; reasons: string[]; sanctionsFlag?: string }
  considered: PackSupplier[]
  /** The best choice among the suppliers considered, worked out when the pack was built (never from a filter). Absent on packs issued before this existed. */
  bestChoice?: { ids: string[]; joint: boolean; line: string }
  ranked: PackRanked[]
  weights: Record<Dim, number>
  differsFromDefault: boolean
  defaultRanking: string[]
  robustness: { label: string; leader: string | null; same: boolean }[]
  scenario: Scenario
  detail: PackDetail[]
  gaps: string[]
  assumptions: string[]
  /** Simulated events at issue time, with impacts, re-score and mitigation actions (closure included). Absent on packs issued before this existed. Every entry is Simulated. */
  simulatedEvents?: PackEvent[]
  confidence: string
  // what the price score was measured against, so a reissued pack says which reference was used. Packs issued before this was recorded used the placeholder and have no entry.
  // which values could enter a score: stand-ins for products not yet delivered, or delivered data only. Packs issued before this was recorded included the stand-ins and have no entry.
  dataBasis?: { basis: DataBasis; label: string; notice: string; standIns: string[]; leftOut: string[] }
  priceReference?: { basis: PriceBasis; used: PriceUsed; usdPerT: number; label: string; detail: string; quotes: number; notice: string; asOf?: string; source?: string }
  // the rules in force when the pack was built, so a historical decision can be reproduced (NFR-04)
  rules: { taxonomyVersion?: number | null; greenBelow: number; redAbove: number; minCoveragePct: number; priceGoodPct: number; priceBadPct: number; defaultWeights: Record<Dim, number>; weightMin: number; weightMax: number; limit: number | null; lastChange: string }
  /** Credibl dataset (and C-07 methodology) in force when issued. Absent on packs issued before this existed. */
  crediblVersions?: CrediblVersionStamp[]
  /** The credit lines the Credibl data in this pack asks for, recorded when it was issued (D-01). Absent on packs issued before this existed. */
  credits?: string[]
}

const priceBasisOf = (indicative: boolean, quotedOn: string | undefined, reference: string) =>
  indicative ? `${reference} (not a market benchmark)` : `Client quote, ${quotedOn ?? 'date not supplied'}`

type PackArgs = { ids: string[]; req: Requirement; weights: Record<Dim, number>; scenario: Scenario; recommendId: string; rationale: string; priceBasis?: PriceBasis; dataBasis?: DataBasis }
/** Every score in the pack is worked out on the data basis it records, whatever the screen is showing at the time. */
export const buildPack = (args: PackArgs): PackData => withDataBasis(args.dataBasis, () => buildPackOnBasis(args))

function buildPackOnBasis(args: PackArgs): PackData {
  const { ids, req, weights, scenario, recommendId, rationale, priceBasis = 'client' } = args
  const basis = activeDataBasis()
  const standIns = METRICS.filter((m) => isStandIn(m.product)).map((m) => `${m.label} (${undeliveredIn(m.product).join(', ')})`)
  const leftOut = METRICS.filter(excludedByBasis).map((m) => `${m.label} (${undeliveredIn(m.product).join(', ')})`)
  const res = compare(ids, weights, req, undefined, priceBasis)
  const ref = res.reference
  const refName = ref.used === 'client' ? 'Client reference price' : ref.used === 'median_quoted' ? 'Median of quoted landed costs' : ref.used === 'placeholder' ? 'Placeholder reference price' : 'No price reference'
  const rec = SUPPLIER_BY_ID[recommendId]
  const differs = DIMS.some((d) => weights[d.id] !== DEFAULT_WEIGHTS[d.id])
  const all = [...res.ranked, ...res.excluded, ...res.insufficient]
  const best = bestChoice(ids, weights, req, priceBasis)

  const ranked: PackRanked[] = res.ranked.map((a, i) => ({
    rank: i + 1, id: a.supplier.id, name: a.supplier.name, overall: a.overall!,
    dims: a.dims as Record<Dim, number>,
    ratings: Object.fromEntries(DIMS.map((d) => [d.id, ratingOf(a.dims[d.id])])) as Record<Dim, string>,
    total: a.landed.total, perTonneWo3: a.landed.perTonneWo3, indicative: a.landed.indicative, goods: a.landed.goods, freight: a.landed.freight, tariff: a.landed.tariff,
    coveragePct: Math.round(a.coverage * 100), confidence: confidenceOf(a.landed, a.coverage, !!quoteOf(a.supplier)?.fx), unknownCosts: a.landed.unknown, priceBasis: priceBasisOf(a.landed.indicative, quoteOf(a.supplier)?.quotedOn, refName),
    staleMetrics: METRICS.filter((m) => (metricStale(m) || lossOf(m.product)) && metricScore(a.supplier, m.id) != null).length, costNote: a.landed.note,
    assay: a.landed.assay ? { pct: Math.round(a.landed.assay.fraction * 10000) / 100, source: a.landed.assay.source, label: a.landed.assay.label } : null,
  }))
  const top = ranked.find((r) => r.id === recommendId)
  const reasons: string[] = []
  if (top) {
    reasons.push(`Ranks ${top.rank} of ${ranked.length} with an overall score of ${top.overall.toFixed(1)} (1 = most favourable).`)
    reasons.push(`${top.indicative ? 'Indicative' : 'Quoted'} total landed cost ${Math.round(top.total).toLocaleString('en-GB')} USD for ${req.volumeT} t of ${req.form}.`)
    const best = DIMS.filter((d) => ratingOf(top.dims[d.id]) === 'green').map((d) => d.short)
    if (best.length) reasons.push(`Green on ${best.join(', ')}.`)
  }
  const robust = robustness(ids, req, weights, scenario, priceBasis)

  const detail: PackDetail[] = ranked.slice(0, 3).map((r) => {
    const s = SUPPLIER_BY_ID[r.id]
    return {
      name: s.name, country: s.country,
      metrics: METRICS.map((m) => {
        const v = metricScore(s, m.id)
        const rule = ruleFor(m.licence)
        return { c07: isC07Derived(m.product) || undefined, label: m.label, standIn: standInLabel(m.product) ?? undefined, notAvailable: excludedByBasis(m) ? notAvailableLabel(m.product) : undefined, score: v, rating: ratingOf(v), representative: isRepresentativeMetric(m) || undefined, source: isRepresentativeMetric(m) ? REPRESENTATIVE_SOURCE : m.source, asOf: isRepresentativeMetric(m) ? '' : m.asOf, licence: isRepresentativeMetric(m) ? '' : m.licence, tier: rule.tier, exportable: rule.exportable, stale: !isRepresentativeMetric(m) && (metricStale(m) || !!lossOf(m.product)) }
      }),
    }
  })

  const gaps: string[] = []
  for (const a of all) {
    if (a.status === 'insufficient') gaps.push(`${a.supplier.name}: not ranked; ${a.missing.length} metrics lack data.`)
    const q = quoteOf(a.supplier)
    if (a.landed.indicative) gaps.push(`${a.supplier.name}: no quote; price is indicative.`)
    if (q?.missing?.length) gaps.push(`${a.supplier.name}: ${q.missing.join(' and ')} not supplied in the quote; treated as unknown, not zero, so the total is incomplete and confidence is lower.`)
    if (q?.fx) gaps.push(`${a.supplier.name}: priced in ${q.fx.currency} and converted at a client-supplied rate of ${q.fx.rate} USD (${q.fx.date}); no approved exchange-rate source is in place.`)
    if (q && !q.paymentTerms) gaps.push(`${a.supplier.name}: payment terms not supplied in the quote.`)
    if (qualFor(a.supplier, req.form) !== 'qualified') gaps.push(`${a.supplier.name}: qualification for ${req.form} is ${qualFor(a.supplier, req.form).replace('_', ' ')}.`)
  }
  gaps.push(basis === 'delivered_only'
    ? joinParts([`Data basis: delivered data only. Left out of every score: ${leftOut.join('; ')}`, SANCTIONS_STAND_IN_NOTE])
    : joinParts([`Data basis: demonstration. These scores include stand-in values for products not yet delivered: ${standIns.join('; ')}. ${STAND_IN_NOTE}`, `Sanctions screening (${SANCTIONS_PRODUCT}) is also a stand-in`]))
  gaps.push('Ownership exposure is not screened (named-entity sanctions screening only).')
  gaps.push('Conflict scores use an annual baseline and may be stale between releases.')
  for (const code of lostCodes()) gaps.push(`Credibl feed ${code} was lost when this pack was built: the values from it are last-known and marked stale.`)

  return {
    generatedAt: new Date().toISOString(),
    requirement: req,
    recommendation: { id: recommendId, name: rec?.name ?? recommendId, rationale, reasons, sanctionsFlag: rec && isSanctionsFlagged(rec) ? SANCTIONS_FLAG_LABEL[sanctionsFlagOf(rec)] : undefined },
    bestChoice: { ids: best.ids, joint: best.joint, line: best.line },
    considered: all.map((a) => ({
      id: a.supplier.id, name: a.supplier.name, country: a.supplier.country, emerging: isEmergingStage(a.supplier.stage),
      status: STATUS_LABEL[a.status], sanctions: SANCTIONS_FLAG_LABEL[sanctionsFlagOf(a.supplier)], screening: packScreening(a.supplier.id),
      reasons: a.reasons, missing: a.status === 'insufficient' ? a.missing : [], total: a.landed.total, indicative: a.landed.indicative,
      coveragePct: Math.round(a.coverage * 100), confidence: confidenceOf(a.landed, a.coverage, !!quoteOf(a.supplier)?.fx), unknownCosts: a.landed.unknown, priceBasis: priceBasisOf(a.landed.indicative, quoteOf(a.supplier)?.quotedOn, refName),
    })),
    ranked, weights: { ...weights }, differsFromDefault: differs,
    defaultRanking: differs ? compare(ids, DEFAULT_WEIGHTS, req, undefined, priceBasis).ranked.map((a) => a.supplier.name) : [],
    robustness: robust.rows.map((r) => ({ label: r.label, leader: r.leader, same: r.same })), scenario: { ...scenario },
    detail, gaps, simulatedEvents: packEvents(),
    assumptions: [
      `Scores run from 1 (most favourable) to 5; green below ${CONFIG.greenBelow}, red above ${CONFIG.redAbove}.`,
      `A supplier is ranked only if at least ${Math.round(CONFIG.minCoverage * 100)}% of applicable metrics have data and every dimension has at least one.`,
      `A freight or tariff value missing from a quote is treated as unknown, not zero: it is excluded from the total and the price score cannot be better than ${CONFIG.unknownCostFloor}.`,
      'Landed cost covers only costs documented in quotes and terms; financing and storage are not estimated.',
      joinParts([`Price score reference: ${ref.label}, USD ${Math.round(ref.usdPerT).toLocaleString('en-GB')} per tonne`, ref.detail, ref.notice]),
      `Indicative prices (no quote) use that reference. The price score is landed cost per tonne against it, 1 at ${Math.round(CONFIG.priceGoodPct * 100)}% or less and 5 at ${Math.round(CONFIG.priceBadPct * 100)}% or more.`,
      joinParts([`Per-tonne WO₃ figures use ${aptContentStatement()}`, 'They do not enter any score']),
      'Landed cost is in USD. The market price proxy shown on the Market overview is in EUR per tonne of product; the two are not compared and no exchange rate is applied.',
      'Items whose licence is not confirmed are withheld from the issued pack and its exports (proposed rule, pending Credibl confirmation).',
      'All data in this prototype is representative; Credibl values come from an API-shaped stand-in.',
      'Scores support the decision; they do not predict supply loss. The pack supports, and does not replace, the client’s own procurement and due-diligence processes.',
    ],
    confidence: 'Each metric carries its source and date in section 7; quoted prices carry the quote date. Confidence is Lower where the price is indicative, a cost input is unknown, the quote used a client-supplied exchange rate, or under 85% of metrics have data.',
    dataBasis: { basis, label: DATA_BASIS_LABEL[basis], notice: joinParts([STAND_IN_NOTE, basis === 'delivered_only' && SANCTIONS_STAND_IN_NOTE]), standIns, leftOut },
    priceReference: { basis: ref.basis, used: ref.used, usdPerT: ref.usdPerT, label: ref.label, detail: ref.detail, quotes: ref.quotes, notice: ref.notice, asOf: ref.asOf, source: ref.source },
    rules: { ...getSettingsSnapshot(), taxonomyVersion: taxonomyVersionInForce() },
    crediblVersions: crediblStamp(shownLines(all.map((a) => ({ id: a.supplier.id, name: a.supplier.name, country: a.supplier.country })), req.delivery)),
    credits: creditLines(crediblStamp().map((v) => v.product)),
  }
}

export { PROFILES, tradeoffSummary }

// ---- decision record and issued packs ----
export type ReviewOutcome = 'confirmed' | 'returned'
export interface DecisionDraft {
  recommendId: string | null
  rationale: string
  recordedBy: string | null
  recordedAt: string | null
  submitted: boolean
  review: { by: string; at: string; outcome: ReviewOutcome; comment: string } | null
}
export interface IssuedPack { version: number; issuedAt: string; issuedBy: string; reviewedBy: string; data: PackData }
interface State { draft: DecisionDraft; packs: IssuedPack[] }

const EMPTY: DecisionDraft = { recommendId: null, rationale: '', recordedBy: null, recordedAt: null, submitted: false, review: null }
const KEY = 'proto.decision.v2' // v2: packs carry evidence columns and the rules in force; v1 packs are not carried over
const STORE = 'decision'
function load(): State {
  const take = (v: State | null): State | null => (v && v.draft && Array.isArray(v.packs) ? v : null)
  if (OFFLINE_PROTOTYPE) {
    try { return take(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? { draft: EMPTY, packs: [] } } catch { return { draft: EMPTY, packs: [] } }
  }
  return take(loadLive<State>(STORE)) ?? { draft: EMPTY, packs: [] }
}
let state = load()
let baseline: State = { draft: { ...state.draft }, packs: [...state.packs] }
const listeners = new Set<() => void>()
type DecisionRemote = { draft: DecisionDraft; packs: IssuedPack[] }
function show(next: State) {
  state = next
  if (OFFLINE_PROTOTYPE) { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } }
  else saveLive(STORE, state)
  listeners.forEach((l) => l())
}
const fromRemote = (out: DecisionRemote): State => ({ draft: { ...EMPTY, ...out.draft }, packs: out.packs ?? [] })
const reflects = (remote: DecisionRemote) => {
  const d = remote.draft ?? EMPTY
  return d.recommendId === state.draft.recommendId && d.rationale === state.draft.rationale && !!d.submitted === !!state.draft.submitted
    && (d.review?.outcome ?? null) === (state.draft.review?.outcome ?? null) && (remote.packs?.length ?? 0) === state.packs.length
}
const resend = (item: OutboxItem, remote: DecisionRemote) => {
  const d = remote.draft ?? EMPTY
  if (item.path === '/decision/draft') {
    const body = item.body as { recommendId?: string | null; rationale?: string }
    return d.recommendId !== (body.recommendId ?? null) || d.rationale !== (body.rationale ?? '')
  }
  if (item.path === '/decision/submit') return !d.submitted
  if (item.path === '/decision/review') return !d.review
  if (item.path === '/decision/issue') return (remote.packs?.length ?? 0) < state.packs.length
  if (item.path === '/decision/reset') return !!(d.recommendId || d.rationale || d.submitted || d.review)
  return true
}
registerStore<DecisionRemote>(STORE, { getPath: '/decision', reflects, resend })
onRescope(() => { state = load(); baseline = { draft: { ...state.draft }, packs: [...state.packs] }; listeners.forEach((l) => l()) })
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useDecision = () => useSyncExternalStore(subscribe, () => state)

/** `typing`: the person is in the recommendation or rationale field, so those two stay as they are on screen. */
export async function refreshDecision(typing?: () => boolean) {
  await syncStore<DecisionRemote>(STORE, '/decision', reflects, (remote) => {
    baseline = fromRemote(remote)
    if (typing?.()) baseline = { ...baseline, draft: { ...baseline.draft, recommendId: state.draft.recommendId, rationale: state.draft.rationale } }
    show(baseline)
  }, resend)
}

// ---- what is being saved now ----
// The screen shows a submit, a review or an issue as done only when the server has confirmed it. A refused or lost write is said, and what the person wrote is kept.
export type Saving = 'submit' | 'confirm' | 'return' | 'issue'
export interface SaveState { saving: Saving | null; failed: Saving | null }
let saveState: SaveState = { saving: null, failed: null }
const saveListeners = new Set<() => void>()
const setSave = (next: SaveState) => { saveState = next; saveListeners.forEach((l) => l()) }
const subscribeSave = (l: () => void) => { saveListeners.add(l); return () => { saveListeners.delete(l) } }
export const useSaving = () => useSyncExternalStore(subscribeSave, () => saveState)
onRescope(() => setSave({ saving: null, failed: null }))

type Done = (ok: boolean) => void
function send(next: State, request: { method: 'POST' | 'PUT'; path: string; body?: unknown }, done?: Done) {
  const refused = prepareWrite()
  if (refused) return false
  if (OFFLINE_PROTOTYPE) { show(next); baseline = { draft: { ...next.draft }, packs: [...next.packs] }; done?.(true); return true }
  const id = nextId(STORE)
  show(next)
  const queued = request.path === '/decision/draft' && request.body && typeof request.body === 'object'
    ? { ...request, body: { ...request.body, clientSeq: id } }
    : request
  enqueue<DecisionRemote>(STORE, id, queued, '/decision', {
    adopt: (saved) => {
      baseline = fromRemote(saved)
      if (latest(STORE, id)) show(baseline)
      done?.(true)
    },
    restore: (remote) => {
      const got = remote ? fromRemote(remote) : { draft: { ...baseline.draft }, packs: [...baseline.packs] }
      baseline = got
      show(got)
      done?.(false)
    },
  })
  return true
}

export const editDraft = (patch: Partial<DecisionDraft>) => {
  // any change to the recommendation or rationale after submission reopens the review
  const reopen = ('recommendId' in patch || 'rationale' in patch) && (state.draft.submitted || state.draft.review)
  const draft = { ...state.draft, ...patch, ...(reopen ? { submitted: false, review: null } : {}) }
  setSave({ ...saveState, failed: null })
  send({ ...state, draft }, { method: 'PUT', path: '/decision/draft', body: { recommendId: draft.recommendId, rationale: draft.rationale } })
}
// Mark one write as being saved, and end it on the server's answer.
const tracked = (kind: Saving, run: (done: Done) => boolean, keep?: () => void) => {
  if (saveState.saving) return
  setSave({ saving: kind, failed: null })
  const sent = run((ok) => { if (!ok) keep?.(); setSave({ saving: null, failed: ok ? null : kind }) })
  if (!sent) setSave({ saving: null, failed: kind })
}
export const submitForReview = (by: string) => {
  const { recommendId, rationale } = state.draft
  const draft = { ...state.draft, recordedBy: by, recordedAt: new Date().toISOString(), submitted: true, review: null }
  // if the save fails, the server's copy comes back; the choice and the text the person wrote stay on screen
  const keep = () => show({ ...state, draft: { ...state.draft, recommendId, rationale, submitted: false } })
  tracked('submit', (done) => send({ ...state, draft }, { method: 'PUT', path: '/decision/draft', body: { recommendId, rationale } }, (ok) => { if (!ok) done(false) })
    && send({ ...state, draft }, { method: 'POST', path: '/decision/submit' }, done), keep)
}
export const recordReview = (by: string, outcome: ReviewOutcome, comment: string, saved?: () => void) => {
  const draft = { ...state.draft, submitted: outcome === 'confirmed', review: { by, at: new Date().toISOString(), outcome, comment } }
  tracked(outcome === 'confirmed' ? 'confirm' : 'return', (done) => send({ ...state, draft }, { method: 'POST', path: '/decision/review', body: { outcome, comment } }, (ok) => { done(ok); if (ok) saved?.() }))
}
// Issuing creates a new frozen version; earlier versions are never changed.
export function issuePack(by: string, data: PackData) {
  const reviewedBy = state.draft.review?.by ?? ''
  const version = state.packs.length + 1
  const next = { ...state, packs: [...state.packs, { version, issuedAt: new Date().toISOString(), issuedBy: by, reviewedBy, data: structuredClone(data) }] }
  tracked('issue', (done) => send(next, { method: 'POST', path: '/decision/issue', body: { data } }, done))
  return state.packs.length
}
export const resetDecision = () => {
  send({ ...state, draft: EMPTY }, { method: 'POST', path: '/decision/reset' })
}
