import { useSyncExternalStore } from 'react'
import { CONFIG, DEFAULT_WEIGHTS, DIMS, PROFILES, type Dim } from './data'
import { OFFLINE_PROTOTYPE, onRescope, enqueue, latest, loadLive, nextId, prepareWrite, registerStore, saveLive, syncStore } from './net'

// Settings the delivery team maintains without a code change, with every change logged.
// The scoring engine reads CONFIG, DEFAULT_WEIGHTS and PROFILES, so saving here applies them in place.
export const CAP_MIN = 2
export const CAP_MAX = 1000

export interface ChangeLogEntry { at: string; by: string; setting: string; from: string; to: string }
export type Weights = Record<Dim, number>
export interface Profile { id: string; label: string; weights: Weights }

export interface Tunables {
  comparisonLimit: number | null
  greenBelow: number
  redAbove: number
  minCoverage: number // 0..1
  priceGoodPct: number // share of the reference price, e.g. 0.95
  priceBadPct: number
  weightMin: number // percent a buyer may give one dimension
  weightMax: number
  weights: Weights // default weightings
  profiles: Profile[]
  // Which Credibl World Monitor licence tier applies to client-facing display (CQ-10, B4). Until confirmed, ratings show and numeric scores are withheld.
  worldMonitorTier: WorldMonitorTier
}
export type WorldMonitorTier = 'unconfirmed' | 'business'
export const TIER_OPTIONS: Record<WorldMonitorTier, string> = { unconfirmed: 'Not confirmed: show ratings only', business: 'Business tier: show numeric scores' }
interface Settings extends Tunables { log: ChangeLogEntry[]; capRule?: number }

const CAP_RULE = 2

const capText = (n: number | null) => (n == null ? 'No cap' : String(n))

const deliberateCapTen = (log: ChangeLogEntry[]) =>
  log.some((e) => (e.setting === 'Comparison limit' || e.setting === 'Comparison cap') && e.to === '10')

function migrateCap(s: Settings): Settings {
  if ((s.capRule ?? 0) >= CAP_RULE) return s
  if (s.comparisonLimit === 10 && !deliberateCapTen(s.log)) return { ...s, comparisonLimit: null, capRule: CAP_RULE }
  return s
}

export const formatSelectionCount = (n: number, cap: number | null, suffix = '') =>
  cap == null ? `${n} selected (no cap)${suffix}` : `${n} of ${cap}${suffix}`

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const DEFAULTS: Tunables = {
  comparisonLimit: CONFIG.comparisonLimit,
  greenBelow: CONFIG.greenBelow,
  redAbove: CONFIG.redAbove,
  minCoverage: CONFIG.minCoverage,
  priceGoodPct: CONFIG.priceGoodPct,
  priceBadPct: CONFIG.priceBadPct,
  weightMin: CONFIG.weightMin,
  weightMax: CONFIG.weightMax,
  weights: { ...DEFAULT_WEIGHTS },
  profiles: clone(PROFILES),
  worldMonitorTier: 'unconfirmed',
}
export const proposedDefaults = (): Tunables => clone(DEFAULTS)

const KEY = 'proto.settings.v2'
const BROADCAST = 'proto.settings.server.v1' // same-tab copy of the shared server doc (dev persona switches)
const STORE = 'settings'
const readBroadcast = (): SavedSettings | null => {
  if (OFFLINE_PROTOTYPE) return null
  try {
    const raw = sessionStorage.getItem(BROADCAST)
    if (!raw) return null
    const v = JSON.parse(raw) as SavedSettings
    return typeof v.version === 'number' ? v : null
  } catch { return null }
}
const writeBroadcast = (saved: SavedSettings) => {
  if (OFFLINE_PROTOTYPE) return
  try { sessionStorage.setItem(BROADCAST, JSON.stringify(saved)) } catch { /* quota or private mode */ }
}
const fresh = (): Settings => ({ ...clone(DEFAULTS), log: [] })
const load = (): Settings => {
  if (OFFLINE_PROTOTYPE) {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const v = JSON.parse(raw)
        if (v && (v.comparisonLimit === null || typeof v.comparisonLimit === 'number') && Array.isArray(v.log) && v.weights && Array.isArray(v.profiles)) {
          return migrateCap({ ...clone(DEFAULTS), ...v })
        }
      }
    } catch { /* storage unavailable: defaults */ }
    return fresh()
  }
  const live = loadLive<Settings>(STORE)
  if (live && (live.comparisonLimit === null || typeof live.comparisonLimit === 'number') && Array.isArray(live.log) && live.weights && Array.isArray(live.profiles)) {
    return migrateCap({ ...clone(DEFAULTS), ...live })
  }
  return fresh()
}

function applyToEngine(s: Tunables) {
  Object.assign(CONFIG, {
    comparisonLimit: s.comparisonLimit, greenBelow: s.greenBelow, redAbove: s.redAbove, minCoverage: s.minCoverage,
    priceGoodPct: s.priceGoodPct, priceBadPct: s.priceBadPct, weightMin: s.weightMin, weightMax: s.weightMax,
  })
  Object.assign(DEFAULT_WEIGHTS, s.weights)
  PROFILES.splice(0, PROFILES.length, ...clone(s.profiles))
}

let state = load()
let baseline = clone(state)
applyToEngine(state)
const listeners = new Set<() => void>()
const publish = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

type SavedSettings = Settings & { version: number }
const tunablesOf = (s: Settings): Tunables => { const { log: _log, ...rest } = s; return rest }
const fromSaved = (saved: SavedSettings): Settings => {
  const { version: _version, ...rest } = saved
  return migrateCap({ ...clone(DEFAULTS), ...rest })
}
function show(next: Settings) {
  state = next
  applyToEngine(state)
  if (OFFLINE_PROTOTYPE) { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } }
  else saveLive(STORE, state)
  publish()
}
const sameTunables = (remote: SavedSettings) => (Object.keys(tunablesOf(state)) as (keyof Tunables)[]).every((k) => JSON.stringify(remote[k]) === JSON.stringify(state[k]))
registerStore<SavedSettings>(STORE, { getPath: '/settings', reflects: sameTunables, resend: () => true })
onRescope(() => {
  const shared = readBroadcast()
  if (shared && shared.version > 0) {
    const next = fromSaved(shared)
    state = next
    baseline = clone(next)
    applyToEngine(state)
    saveLive(STORE, state)
  } else {
    state = load()
    baseline = clone(state)
    applyToEngine(state)
  }
  listeners.forEach((l) => l())
})

export async function refreshSettings() {
  await syncStore<SavedSettings>(STORE, '/settings', sameTunables, (remote) => {
    if (remote.version === 0) return
    writeBroadcast(remote)
    const next = fromSaved(remote)
    baseline = clone(next)
    show(next)
  })
}

export const getLimit = (): number | null => state.comparisonLimit

export function validateCap(n: number): string | null {
  if (!Number.isInteger(n)) return 'Enter a whole number.'
  if (n < CAP_MIN) return `The limit must be at least ${CAP_MIN}: a comparison needs two suppliers.`
  if (n > CAP_MAX) return `The cap cannot exceed ${CAP_MAX}.`
  return null
}

/** @deprecated use validateCap when a number cap is enabled */
export const validateLimit = validateCap

const wTotal = (w: Weights) => DIMS.reduce((a, d) => a + (Number.isFinite(w[d.id]) ? w[d.id] : 0), 0)
const wText = (w: Weights) => DIMS.map((d) => `${d.short} ${w[d.id]}%`).join(' · ')
const wOutside = (w: Weights, lo: number, hi: number) => DIMS.filter((d) => !(w[d.id] >= lo && w[d.id] <= hi)).map((d) => d.short)

export function validateBands(green: number, red: number): string | null {
  if (!Number.isFinite(green) || !Number.isFinite(red)) return 'Enter both band values.'
  if (green < 1 || red > 5) return 'Bands must lie between 1 and 5.'
  if (green >= red) return 'Green must be below red.'
  return null
}
export function validateCoverage(pct: number): string | null {
  if (!Number.isFinite(pct) || !Number.isInteger(pct)) return 'Enter a whole percentage.'
  if (pct < 50 || pct > 100) return 'The minimum must be between 50% and 100%.'
  return null
}
export function validatePriceScale(goodPct: number, badPct: number): string | null {
  if (!Number.isFinite(goodPct) || !Number.isFinite(badPct)) return 'Enter both percentages.'
  if (goodPct <= 0 || goodPct >= badPct) return 'The best-score level must be below the worst-score level.'
  return null
}
export function validateWeightRange(lo: number, hi: number, defaults: Weights, profiles: Profile[]): string | null {
  if (![lo, hi].every(Number.isInteger)) return 'Enter whole percentages.'
  if (lo < 0 || hi > 100 || lo > hi) return 'The range must satisfy 0 ≤ least ≤ most ≤ 100.'
  const bad = wOutside(defaults, lo, hi)
  if (bad.length) return `Default weightings fall outside the range for: ${bad.join(', ')}. Change them first or widen the range.`
  const p = profiles.find((x) => wOutside(x.weights, lo, hi).length)
  if (p) return `The “${p.label}” profile falls outside the range. Change it first or widen the range.`
  return null
}
export function validateWeights(w: Weights, lo = state.weightMin, hi = state.weightMax): string | null {
  if (!DIMS.every((d) => Number.isInteger(w[d.id]))) return 'Weights must be whole percentages.'
  if (wTotal(w) !== 100) return `Weights total ${wTotal(w)}%; they must total 100%.`
  const bad = wOutside(w, lo, hi)
  return bad.length ? `Outside the allowed range of ${lo}% to ${hi}% for: ${bad.join(', ')}.` : null
}
export function validateProfiles(ps: Profile[], lo = state.weightMin, hi = state.weightMax): string | null {
  const labels = new Set<string>()
  for (const p of ps) {
    const name = p.label.trim()
    if (!name) return 'Every profile needs a name.'
    if (labels.has(name.toLowerCase())) return `Two profiles are called “${name}”.`
    labels.add(name.toLowerCase())
    const e = validateWeights(p.weights, lo, hi)
    if (e) return `${name}: ${e}`
  }
  return null
}

function commit(next: Tunables, entries: Omit<ChangeLogEntry, 'at' | 'by'>[], by: string): string | null {
  if (!entries.length) return null
  const refused = prepareWrite()
  if (refused) return refused
  const at = new Date().toISOString()
  const optimistic: Settings = { ...next, capRule: state.capRule, log: [...entries.map((e) => ({ at, by, ...e })), ...state.log].slice(0, 200) }
  if (OFFLINE_PROTOTYPE) { show(optimistic); baseline = clone(state); return null }
  const id = nextId(STORE)
  show(optimistic)
  enqueue<SavedSettings>(STORE, id, { method: 'PUT', path: '/settings', body: { ...next, clientSeq: id } }, '/settings', {
    adopt: (saved) => {
      writeBroadcast(saved)
      const got = fromSaved(saved)
      baseline = clone(got)
      if (latest(STORE, id)) show(got)
    },
    restore: (remote) => {
      const got = remote && remote.version > 0 ? fromSaved(remote) : clone(baseline)
      baseline = clone(got)
      show(got)
    },
  })
  return null
}

export function setComparisonCap(next: number | null, by: string): string | null {
  if (next != null) {
    const err = validateCap(next)
    if (err) return err
  }
  if (next === state.comparisonLimit) return null
  return commit(
    { ...state, comparisonLimit: next },
    [{ setting: 'Comparison cap', from: capText(state.comparisonLimit), to: capText(next) }],
    by,
  )
}

export function setComparisonLimit(n: number, by: string): string | null {
  return setComparisonCap(n, by)
}

export function setBands(green: number, red: number, by: string): string | null {
  const err = validateBands(green, red)
  if (err) return err
  const entries = []
  if (green !== state.greenBelow) entries.push({ setting: 'Green below', from: String(state.greenBelow), to: String(green) })
  if (red !== state.redAbove) entries.push({ setting: 'Red above', from: String(state.redAbove), to: String(red) })
  return commit({ ...state, greenBelow: green, redAbove: red }, entries, by)
}

export function setMinCoverage(pct: number, by: string): string | null {
  const err = validateCoverage(pct)
  if (err) return err
  const to = pct / 100
  if (to === state.minCoverage) return null
  return commit({ ...state, minCoverage: to }, [{ setting: 'Minimum data to rank', from: `${Math.round(state.minCoverage * 100)}%`, to: `${pct}%` }], by)
}

export function setPriceScale(goodPct: number, badPct: number, by: string): string | null {
  const err = validatePriceScale(goodPct, badPct)
  if (err) return err
  const entries = []
  if (goodPct / 100 !== state.priceGoodPct) entries.push({ setting: 'Price score 1 at or below', from: `${Math.round(state.priceGoodPct * 100)}% of reference`, to: `${goodPct}% of reference` })
  if (badPct / 100 !== state.priceBadPct) entries.push({ setting: 'Price score 5 at or above', from: `${Math.round(state.priceBadPct * 100)}% of reference`, to: `${badPct}% of reference` })
  return commit({ ...state, priceGoodPct: goodPct / 100, priceBadPct: badPct / 100 }, entries, by)
}

export function setWeightRange(lo: number, hi: number, by: string): string | null {
  const err = validateWeightRange(lo, hi, state.weights, state.profiles)
  if (err) return err
  if (lo === state.weightMin && hi === state.weightMax) return null
  return commit({ ...state, weightMin: lo, weightMax: hi }, [{ setting: 'Buyer weight range', from: `${state.weightMin}% to ${state.weightMax}%`, to: `${lo}% to ${hi}%` }], by)
}

export function setWorldMonitorTier(tier: WorldMonitorTier, by: string): string | null {
  if (!(tier in TIER_OPTIONS)) return 'Choose a licence tier.'
  if (tier === state.worldMonitorTier) return null
  return commit({ ...state, worldMonitorTier: tier }, [{ setting: 'World Monitor display tier', from: TIER_OPTIONS[state.worldMonitorTier], to: TIER_OPTIONS[tier] }], by)
}

export function setDefaultWeights(w: Weights, by: string): string | null {
  const err = validateWeights(w)
  if (err) return err
  if (DIMS.every((d) => w[d.id] === state.weights[d.id])) return null
  return commit({ ...state, weights: { ...w } }, [{ setting: 'Default weightings', from: wText(state.weights), to: wText(w) }], by)
}

export function setProfiles(ps: Profile[], by: string): string | null {
  const clean = ps.map((p) => ({ ...p, label: p.label.trim() }))
  const err = validateProfiles(clean)
  if (err) return err
  const before = new Map(state.profiles.map((p) => [p.id, p]))
  const entries: Omit<ChangeLogEntry, 'at' | 'by'>[] = []
  for (const p of clean) {
    const old = before.get(p.id)
    if (!old) entries.push({ setting: `Weighting profile “${p.label}”`, from: 'not present', to: wText(p.weights) })
    else if (old.label !== p.label || DIMS.some((d) => old.weights[d.id] !== p.weights[d.id])) {
      entries.push({ setting: `Weighting profile “${p.label}”`, from: `${old.label}: ${wText(old.weights)}`, to: wText(p.weights) })
    }
    before.delete(p.id)
  }
  before.forEach((old) => entries.push({ setting: `Weighting profile “${old.label}”`, from: wText(old.weights), to: 'removed' }))
  return commit({ ...state, profiles: clone(clean) }, entries, by)
}

export const useSettings = () => useSyncExternalStore(subscribe, () => state)

// What was in force, recorded on each decision pack so a historical decision can be reproduced.
export function getSettingsSnapshot() {
  return {
    greenBelow: state.greenBelow, redAbove: state.redAbove, minCoveragePct: Math.round(state.minCoverage * 100),
    priceGoodPct: Math.round(state.priceGoodPct * 100), priceBadPct: Math.round(state.priceBadPct * 100),
    defaultWeights: { ...state.weights }, weightMin: state.weightMin, weightMax: state.weightMax, limit: state.comparisonLimit,
    lastChange: state.log[0]?.at ?? 'proposed defaults, no changes',
  }
}
