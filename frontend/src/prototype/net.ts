import { useSyncExternalStore } from 'react'
import { clearFolds } from './folds'
import { clearTableFilters } from './tablefilters'
import { ApiError, api } from '../api/client'
import { clearScreenFilters } from './filterStore'

// localStorage is the store only for the offline prototype build. Otherwise the server is the source of truth.
export const OFFLINE_PROTOTYPE = import.meta.env.VITE_OFFLINE_PROTOTYPE === '1'
export const DISCONNECT = 'Not connected: changes are not being saved'

type Conn = 'unknown' | 'up' | 'down'
let conn: Conn = 'unknown'
let writeError: string | null = null
let snap = { down: false, writeError: null as string | null }
const listeners = new Set<() => void>()

function publish() {
  snap = { down: conn === 'down', writeError }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useConnection = () => useSyncExternalStore(subscribe, () => snap)
export const clearWriteError = () => { if (writeError) { writeError = null; publish() } }

export function prepareWrite(): string | null {
  if (OFFLINE_PROTOTYPE) return null
  if (conn === 'down') return DISCONNECT
  return null
}

export function markUp() {
  const changed = conn !== 'up' || writeError === DISCONNECT
  conn = 'up'
  if (writeError === DISCONNECT) writeError = null
  if (changed) publish()
}

export function noteFailure(error: unknown) {
  if (error instanceof ApiError && (error.status === 0 || error.status === 401)) {
    if (conn !== 'down') { conn = 'down'; publish() }
  }
}

function setWriteError(message: string) {
  writeError = message
  publish()
}

export function reportWriteError(error: unknown) {
  if (error instanceof ApiError && (error.status === 0 || error.status === 401)) {
    conn = 'down'
    writeError = DISCONNECT
  } else {
    writeError = error instanceof ApiError ? error.message : 'The change could not be saved.'
  }
  publish()
}

// ---- same-tab cache and the unacked write queue (not localStorage) ----

export interface OutboxItem { id: number; method: 'POST' | 'PUT'; path: string; body: unknown }

// What a store keeps in this tab (the copy of the server's data it shows, and the writes not yet acknowledged) belongs to ONE scope: the signed-in person, their customer,
// the commodity and their role. Every key carries the scope, so another person, customer or commodity can neither read nor count it as ready. Until a scope is set
// (nobody signed in) the scope is "none".
let scope = 'none'
export const currentScope = () => scope
const liveKey = (store: string) => `proto.live.v1.${scope}.${store}`
const outKey = (store: string) => `proto.outbox.v1.${scope}.${store}`
const epochKey = (store: string) => `proto.epoch.v1.${scope}.${store}`
const floorKey = (store: string) => `proto.floor.v1.${scope}.${store}`

const rescopers: (() => void)[] = []
/** A store registers how to drop what it holds in memory and take up the new scope's copy (or its seed). */
export const onRescope = (fn: () => void) => { rescopers.push(fn) }
/** Called when the person, customer, commodity or role changes (and at sign-out, with "none"). Returns true if the scope changed: the caller then loads the stores again. */
export function setScope(next: string): boolean {
  if (OFFLINE_PROTOTYPE || next === scope) return false // the offline prototype keeps everything local, in the browser, by design
  scope = next
  scopeHydrating = true
  answered.clear()
  heldAtStart.clear()
  rescopers.forEach((fn) => fn())
  readyListeners.forEach((l) => l())
  return true
}
/** The session ends (sign-out, expiry, another person signing in): nothing of it stays shown or counted as ready. */
export function endSession() { clearSessionCopies(); clearScreenFilters(); clearFolds(); clearTableFilters(); setScope('none') }
/** At sign-out: remove every copy of server data this tab holds, for every scope. Unacknowledged writes stay under their own scope and are replayed only for that person. */
export function clearSessionCopies() {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith('proto.live.v1.')) sessionStorage.removeItem(k)
  } catch { /* private mode */ }
}

function sessionGet(key: string): string | null {
  try { return sessionStorage.getItem(key) } catch { return null }
}
function sessionSet(key: string, value: string) {
  try { sessionStorage.setItem(key, value) } catch { /* quota or private mode */ }
}

// ---- the first answer ----
// Every server-synced store starts from a seed (or an empty value) and gets the real data from the server a moment after the page opens. Until a store has had its first
// answer, a screen that reads it must say it is loading: a seed must not pass for real data, and an empty seed must not show an empty-state message.
// A store counts as ready when the offline prototype is running (everything is local), when a copy of the real data from earlier in this session is held, once the server
// has answered, or once it has failed to answer (so a screen never says Loading for ever).
const answered = new Set<string>()
const heldAtStart = new Map<string, boolean>()
const readyListeners = new Set<() => void>()
let scopeHydrating = false
/** The shared stores are being reloaded after a scope change; screens must wait rather than trust a per-scope session copy. */
export function endScopeHydration() {
  scopeHydrating = false
  readyListeners.forEach((l) => l())
}
export const STORE_LABEL: Record<string, string> = { master: 'the supplier master', quotes: 'the quotes', settings: 'the configuration', readiness: 'data readiness', decision: 'the decision pack', review: 'the review queue' }
export function markAnswered(store: string) {
  if (answered.has(store)) return
  answered.add(store)
  readyListeners.forEach((l) => l())
}
export function storeReady(store: string): boolean {
  if (OFFLINE_PROTOTYPE || answered.has(store)) return true
  if (scopeHydrating) return false
  // One shared settings document on the server; a per-scope session copy can be behind other users' saves.
  if (store === 'settings') return false
  if (!heldAtStart.has(store)) heldAtStart.set(store, scope !== 'none' && sessionGet(liveKey(store)) !== null)
  return heldAtStart.get(store) === true
}
const subscribeReady = (l: () => void) => { readyListeners.add(l); return () => { readyListeners.delete(l) } }
/** The first store in the list that has not had its first answer, or null when all have. */
export function useFirstUnready(stores: readonly string[]): string | null {
  return useSyncExternalStore(subscribeReady, () => stores.find((s) => !storeReady(s)) ?? null)
}

export function loadLive<T>(store: string): T | null {
  if (OFFLINE_PROTOTYPE || scope === 'none') return null
  try {
    const raw = sessionGet(liveKey(store))
    return raw ? JSON.parse(raw) as T : null
  } catch { return null }
}

export function saveLive(store: string, value: unknown) {
  if (OFFLINE_PROTOTYPE || scope === 'none') return
  sessionSet(liveKey(store), JSON.stringify(value))
}

function readOutbox(store: string): OutboxItem[] {
  try {
    const v = JSON.parse(sessionGet(outKey(store)) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

function writeOutbox(store: string, items: OutboxItem[]) {
  sessionSet(outKey(store), JSON.stringify(items))
}

function pushOutbox(store: string, item: OutboxItem) {
  const items = readOutbox(store).filter((x) => x.id !== item.id)
  items.push(item)
  writeOutbox(store, items)
}

function dropOutbox(store: string, id: number) {
  writeOutbox(store, readOutbox(store).filter((x) => x.id !== id))
}

function clearOutbox(store: string) {
  writeOutbox(store, [])
}

export function nextId(store: string): number {
  const n = Number(sessionGet(epochKey(store)) ?? 0) + 1
  sessionSet(epochKey(store), String(n))
  return n
}

export function latest(store: string, id: number) {
  return alive(store, id) && Number(sessionGet(epochKey(store)) ?? 0) === id
}

function alive(store: string, id: number) {
  return id > Number(sessionGet(floorKey(store)) ?? 0)
}

function abandon(store: string) {
  sessionSet(floorKey(store), sessionGet(epochKey(store)) ?? '0')
  clearOutbox(store)
}

const tails = new Map<string, Promise<void>>()
const inflight = new Set<string>()
const flightKey = (store: string, id: number) => `${store}:${id}`

// Attach handlers immediately. A refusal can arrive before the queue reaches this write, and an unhandled rejection would never reach the screen.
function capture<T>(promise: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  return promise.then((value) => ({ ok: true as const, value }), (error) => ({ ok: false as const, error }))
}
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Method = 'POST' | 'PUT'

interface Policy<T> {
  getPath: string
  reflects: (remote: T) => boolean
  resend: (item: OutboxItem, remote: T) => boolean
}
const policies = new Map<string, Policy<unknown>>()

// Registered at module load so a write can replay earlier queued writes before itself, even before the first refresh.
export function registerStore<T>(store: string, policy: Policy<T>) {
  policies.set(store, policy as Policy<unknown>)
}

function chain(store: string, run: () => Promise<void>): Promise<void> {
  const prev = tails.get(store) ?? Promise.resolve()
  const job = prev.then(run, run)
  tails.set(store, job.then(() => undefined, () => undefined))
  return job
}

async function send<T>(method: Method, path: string, body: unknown): Promise<T> {
  return method === 'POST' ? api.post<T>(path, body, true) : api.put<T>(path, body, true)
}

// A new write waits for the unacked writes ahead of it. A matching server copy is not sent again.
async function drainOlder(store: string, id: number) {
  const older = readOutbox(store).filter((item) => item.id < id)
  const policy = policies.get(store)
  if (!older.length || !policy) return
  let remote = await api.get<unknown>(policy.getPath)
  if (policy.reflects(remote)) {
    for (const item of older) dropOutbox(store, item.id)
    return
  }
  for (const item of older) {
    if (!alive(store, item.id)) return
    if (inflight.has(flightKey(store, item.id))) continue
    if (policy.resend(item, remote)) remote = await send(item.method, item.path, item.body)
    dropOutbox(store, item.id)
  }
}

export function enqueue<T>(
  store: string,
  id: number,
  request: { method: Method; path: string; body?: unknown | (() => Promise<unknown>) },
  getPath: string,
  hooks: { adopt: (saved: T) => void; restore: (remote: T | null) => void },
) {
  if (OFFLINE_PROTOTYPE) return
  let started: Promise<{ ok: true; value: T } | { ok: false; error: unknown }> | null = null
  const key = flightKey(store, id)
  if (typeof request.body !== 'function') {
    if (!alive(store, id)) return
    pushOutbox(store, { id, method: request.method, path: request.path, body: request.body })
    // Start in this turn. A click that then navigates must not leave the request queued behind a refresh.
    inflight.add(key)
    started = capture(send<T>(request.method, request.path, request.body))
  }
  chain(store, async () => {
    if (!alive(store, id)) return
    let body = request.body
    if (typeof body === 'function') {
      body = await body()
      if (!alive(store, id)) return
      pushOutbox(store, { id, method: request.method, path: request.path, body })
      inflight.add(key)
      started = capture(send<T>(request.method, request.path, body))
    }
    let attempt = 0
    for (;;) {
      try {
        await drainOlder(store, id)
        if (!alive(store, id) || !readOutbox(store).some((item) => item.id === id)) return
        const flight = started
        started = null
        const result = await (flight ?? capture(send<T>(request.method, request.path, body)))
        if (!result.ok) throw result.error
        const saved = result.value
        if (!alive(store, id)) return
        dropOutbox(store, id)
        markUp()
        if (writeError) { writeError = null; publish() }
        hooks.adopt(saved)
        return
      } catch (error) {
        if (!alive(store, id)) return
        const status = error instanceof ApiError ? error.status : 0
        if (status === 0 && attempt < 3) { attempt += 1; await delay(200 * attempt); continue }
        abandon(store)
        const network = status === 0 || status === 401
        if (network) { conn = 'down'; setWriteError(DISCONNECT) }
        else setWriteError(error instanceof ApiError ? error.message : 'The change was not saved.')
        let remote: T | null = null
        try { remote = await api.get<T>(getPath); if (!network) markUp() } catch (getError) { noteFailure(getError) }
        hooks.restore(remote)
        return
      } finally {
        if (started === null) inflight.delete(key)
      }
    }
  })
}

// On the next page, keep the unacked queue in order. Replay a write only when the server does not already have it.
export function syncStore<T>(
  store: string,
  getPath: string,
  reflects: (remote: T) => boolean,
  adopt: (remote: T) => void,
  resend: (item: OutboxItem, remote: T) => boolean = () => true,
): Promise<void> {
  if (OFFLINE_PROTOTYPE) return Promise.resolve()
  registerStore(store, { getPath, reflects, resend })
  // The scope this refresh was asked for. A answer that comes back after another person has signed in on the tab belongs to the old scope: it is not adopted and
  // does not count as the new person's first answer (a request still in flight from before the switch used to mark the store ready while the new person's own request was pending).
  const asked = scope
  return chain(store, async () => {
  try {
    let remote = await api.get<T>(getPath)
    markUp()
    if (scope !== asked) return
    const box = readOutbox(store)
    // A save is already on its way. Adopting this response would wipe what the user just changed.
    if (box.some((item) => inflight.has(flightKey(store, item.id)))) return
    if (box.length && !reflects(remote)) {
      for (const item of box) {
        if (inflight.has(flightKey(store, item.id))) continue
        if (!resend(item, remote)) continue
        remote = await send<T>(item.method, item.path, item.body)
      }
    }
    for (const item of box) if (!inflight.has(flightKey(store, item.id))) dropOutbox(store, item.id)
    adopt(remote)
  } catch (error) {
    noteFailure(error)
  }
  }).finally(() => { if (scope === asked) markAnswered(store) })
}
