import { useSyncExternalStore } from 'react'
import { SUPPLIERS, setQuoteOverrides, type CostInput, type Quote, type Supplier } from './data'
import { aliasIndex } from './master'
import { OFFLINE_PROTOTYPE, onRescope, enqueue, latest, loadLive, nextId, prepareWrite, registerStore, saveLive, syncStore } from './net'

// Client quotes loaded from CSV. Original rows are validated and mapped (version below); accepted rows replace the
// supplier's quote, rejected rows stay out of the scores and landed cost until corrected and re-loaded.
export const MAPPING_VERSION = 'quote-template v2'
export const FIELDS = [
  { column: 'supplier', field: 'Supplier (name or identifier)', required: true },
  { column: 'price_usd_per_t', field: 'Unit price (in the quote currency)', required: true },
  { column: 'currency', field: 'Currency (USD, or another with fx_rate and fx_rate_date)', required: true },
  { column: 'unit', field: 'Price unit (t or kg)', required: true },
  { column: 'freight_usd', field: 'Freight (USD)', required: false },
  { column: 'insurance_usd', field: 'Insurance (USD)', required: false },
  { column: 'handling_usd', field: 'Handling (USD)', required: false },
  { column: 'tariff_pct', field: 'Duty or tariff (%)', required: false },
  { column: 'payment_terms', field: 'Payment terms (for example Net 60)', required: false },
  { column: 'lead_weeks', field: 'Lead time (weeks)', required: true },
  { column: 'quote_date', field: 'Quote date (YYYY-MM-DD)', required: true },
  { column: 'fx_rate', field: 'USD per unit of the quote currency (non-USD quotes only)', required: false },
  { column: 'fx_rate_date', field: 'Date of the exchange rate (YYYY-MM-DD)', required: false },
  { column: 'assay_wo3_pct', field: 'Assay: WO3 content of the product, in per cent (optional; without it the requirement\'s assay or the minimum specification is used)', required: false },
] as const

export const TEMPLATE_CSV = FIELDS.map((f) => f.column).join(',') + '\n'

export const SAMPLE_CSV = `supplier,price_usd_per_t,currency,unit,freight_usd,insurance_usd,handling_usd,tariff_pct,payment_terms,lead_weeks,quote_date,fx_rate,fx_rate_date
Ardenne Tungsten Refining,40000,USD,t,45000,9000,6000,0,Net 60,8,2026-11-20,,
Bao Viet Tungsten,38000,USD,t,90000,18000,12000,5,Net 45,10,2026-11-20,,
Costa Alta Mining,41000,USD,t,32000,8000,5000,0,Net 60,6,2026-11-20,,
Lee & Han Materials,42500,USD,t,36000,8000,6000,0,Net 30,7,2026-11-20,,
Huye Highlands Mining,39.5,USD,kg,70000,15000,10000,,Letter of credit,12,2026-11-18,,
Illimani Resources,36000,EUR,t,30000,6000,4000,0,Net 60,9,2026-11-19,,
Jackson Ridge,44000,USD,t,52000,10000,8000,0,Net 60,14,2026-11-20,,
Unknown Metals Ltd,40000,USD,t,40000,6000,4000,0,Net 60,8,2026-11-20,,
Fergana Minerals,41500,USD,t,,,,0,,11,2025-06-01,,
`

export type RowStatus = 'accepted' | 'warning' | 'rejected'
export interface RowResult {
  line: number
  raw: Record<string, string>
  status: RowStatus
  supplier?: Supplier
  quote?: Quote
  candidates?: Supplier[]
  messages: string[]
}
export interface ParseResult { columns: { column: string; found: boolean; required: boolean; field: string }[]; rows: RowResult[]; fatal?: string }

function splitCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function matchSupplier(input: string): { supplier?: Supplier; ambiguous?: Supplier[] } {
  const n = norm(input)
  if (!n) return {}
  const exact = SUPPLIERS.find((s) => s.id.toLowerCase() === n || norm(s.name) === n)
  if (exact) return { supplier: exact }
  const byAlias = aliasIndex().find((x) => norm(x.alias) === n)
  if (byAlias) return { supplier: SUPPLIERS.find((s) => s.id === byAlias.id) }
  const first = n.split(' ')[0]
  const cands = SUPPLIERS.filter((s) => norm(s.name).startsWith(n) || n.startsWith(norm(s.name)) || (first.length > 3 && norm(s.name).split(' ')[0] === first))
  return cands.length ? { ambiguous: cands } : {}
}

const today = new Date('2026-11-26T00:00:00Z')

// Validate one row against the quote template. Used for the first load and again when an analyst corrects a row (replay).
export function validateRow(raw: Record<string, string>, line: number): RowResult {
    const res: RowResult = { line, raw, status: 'accepted', messages: [] }
    const reject = (m: string) => { res.status = 'rejected'; res.messages.push(m) }
    const warn = (m: string) => { if (res.status === 'accepted') res.status = 'warning'; res.messages.push(m) }

    const m = matchSupplier(raw.supplier)
    if (m.supplier) res.supplier = m.supplier
    else if (m.ambiguous) { res.candidates = m.ambiguous; reject(`Ambiguous supplier match (${m.ambiguous.map((s) => s.name).join(' or ')}); an analyst must confirm it before the quote counts.`) }
    else reject(`Supplier “${raw.supplier}” is not in the registry or Supplier Master.`)

    let price = Number(raw.price_usd_per_t)
    if (raw.price_usd_per_t === '' || !Number.isFinite(price) || price <= 0) reject('Price is missing or not a positive number.')
    const unit = raw.unit.toLowerCase()
    if (['t', 'tonne', 'tonnes', 'mt'].includes(unit)) { /* per tonne already */ }
    else if (unit === 'kg') { price *= 1000; warn('Price converted from per kg to per tonne (×1000); original kept.') }
    else reject(`Unit “${raw.unit}” is not recognised (use t or kg).`)
    const ccy = raw.currency.toUpperCase()
    let fx: Quote['fx']
    if (ccy !== 'USD') {
      const rate = Number(raw.fx_rate)
      const rdate = raw.fx_rate_date ?? ''
      const rd = new Date(`${rdate}T00:00:00Z`)
      if (!ccy) reject('Currency is blank.')
      else if (raw.fx_rate === undefined || raw.fx_rate === '' || !Number.isFinite(rate) || rate <= 0) reject(`Currency ${ccy} needs fx_rate (USD per 1 ${ccy}) and fx_rate_date; none was supplied, and no exchange-rate owner is named yet.`)
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(rdate) || Number.isNaN(rd.getTime()) || rd.getTime() > today.getTime()) reject(`Currency ${ccy}: fx_rate_date is missing, not in YYYY-MM-DD form, or in the future.`)
      else { fx = { currency: ccy, rate, date: rdate }; price *= rate; warn(`Converted from ${ccy} at ${rate} USD per ${ccy} (${rdate}). The rate is client-supplied, not an approved reference rate, so confidence is lower.`) }
    }

    const lead = Number(raw.lead_weeks)
    if (raw.lead_weeks === '' || !Number.isFinite(lead) || lead <= 0) reject('Lead time is missing or not a positive number of weeks.')

    const date = new Date(`${raw.quote_date}T00:00:00Z`)
    let age = 0
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.quote_date) || Number.isNaN(date.getTime())) reject('Quote date is missing or not in YYYY-MM-DD form.')
    else {
      age = Math.round((today.getTime() - date.getTime()) / 86400000)
      if (age < 0) reject('Quote date is in the future.')
      else if (age > 90) warn(`Quote is ${age} days old; check it is still valid.`)
    }

    // Freight, insurance and handling are separate inputs. A file from the older template has one combined freight column.
    const combined = !('insurance_usd' in raw) && !('handling_usd' in raw)
    const missingFields: CostInput[] = []
    const amount = (key: string, label: string, name: CostInput): number => {
      if (raw[key] === undefined || raw[key] === '') { missingFields.push(name); warn(`${label} not supplied; treated as unknown (not zero), which lowers confidence.`); return 0 }
      const n = Number(raw[key])
      if (!Number.isFinite(n) || n < 0) { reject(`${label} is not a valid amount.`); return 0 }
      return n
    }
    let freight = 0, insurance = 0, handling = 0, tariff = 0
    if (combined) { freight = amount('freight_usd', 'Freight, insurance and handling (combined column)', 'freight') }
    else {
      freight = amount('freight_usd', 'Freight', 'freight')
      insurance = amount('insurance_usd', 'Insurance', 'insurance')
      handling = amount('handling_usd', 'Handling', 'handling')
    }
    if (raw.tariff_pct === '' || raw.tariff_pct === undefined) { missingFields.push('tariff'); warn('Tariff not supplied; treated as unknown (not zero), which lowers confidence.') }
    else { tariff = Number(raw.tariff_pct); if (!Number.isFinite(tariff) || tariff < 0 || tariff > 100) reject('Tariff must be between 0 and 100 per cent.') }
    const terms = (raw.payment_terms ?? '').trim()
    let assay: number | undefined
    if ((raw.assay_wo3_pct ?? '').trim() !== '') {
      const pct = Number(raw.assay_wo3_pct)
      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) reject('Assay must be a WO3 content above 0 and up to 100 per cent. Leave it empty to use the minimum specification.')
      else assay = pct / 100
    }

    if (res.status !== 'rejected' && res.supplier) {
      res.quote = {
        priceUsdPerT: price, freightUsd: freight + insurance + handling, tariffPct: tariff, leadWeeks: lead, quotedOn: raw.quote_date,
        ...(combined ? {} : { split: { freightUsd: freight, insuranceUsd: insurance, handlingUsd: handling } }),
        ...(terms ? { paymentTerms: terms } : {}), ...(fx ? { fx } : {}), ...(assay != null ? { assay } : {}), ...(missingFields.length ? { missing: missingFields } : {}),
      }
    }
    return res
}

let stagedText = ''
let stagedRows: RowResult[] | null = null

export function parseQuotes(text: string): ParseResult {
  stagedText = text
  const table = splitCsv(text)
  if (table.length < 2) return { columns: [], rows: [], fatal: 'The file has no data rows.' }
  const header = table[0].map((h) => h.trim().toLowerCase())
  const columns = FIELDS.map((f) => ({ column: f.column, found: header.includes(f.column), required: f.required, field: f.field }))
  const missing = columns.filter((c) => c.required && !c.found)
  if (missing.length) return { columns, rows: [], fatal: `Required column${missing.length > 1 ? 's' : ''} missing: ${missing.map((m) => m.column).join(', ')}. Use the template.` }

  const rows: RowResult[] = table.slice(1).map((cells, i) => validateRow(Object.fromEntries(header.map((h, k) => [h, (cells[k] ?? '').trim()])), i + 2))
  stagedRows = rows
  return { columns, rows }
}

// ---- store ----
export interface LoadLogEntry { at: string; by: string; file: string; accepted: number; rejected: number; note?: string }
export interface QuoteMeta { file: string; loadedAt: string; by: string }
interface State { quotes: Record<string, Quote | null>; meta: Record<string, QuoteMeta>; log: LoadLogEntry[]; version: number }

const KEY = 'proto.quotes.v2' // v2: split cost inputs, payment terms and exchange rate
const STORE = 'quotes'
const empty = (): State => ({ quotes: {}, meta: {}, log: [], version: 0 })
function load(): State {
  const take = (v: Partial<State> | null): State | null => (v && v.quotes && v.meta && Array.isArray(v.log) ? { quotes: v.quotes, meta: v.meta, log: v.log, version: 0 } : null)
  if (OFFLINE_PROTOTYPE) {
    try { return take(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? empty() } catch { return empty() }
  }
  return take(loadLive<State>(STORE)) ?? empty()
}
let state = load()
let baseline = JSON.parse(JSON.stringify(state)) as State
setQuoteOverrides(state.quotes)
const listeners = new Set<() => void>()
type RemoteQuotes = Omit<State, 'version'> & { version: number }
function show(next: Omit<State, 'version'>) {
  state = { ...next, version: state.version + 1 }
  setQuoteOverrides(state.quotes)
  if (OFFLINE_PROTOTYPE) { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } }
  else saveLive(STORE, state)
  listeners.forEach((l) => l())
}
const reflects = (remote: RemoteQuotes) => JSON.stringify(remote.quotes) === JSON.stringify(state.quotes)
registerStore<RemoteQuotes>(STORE, { getPath: '/quotes', reflects, resend: () => true })
onRescope(() => { state = load(); baseline = JSON.parse(JSON.stringify(state)) as State; setQuoteOverrides(state.quotes); listeners.forEach((l) => l()) })
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useQuotes = () => useSyncExternalStore(subscribe, () => state)

export async function refreshQuotes() {
  await syncStore<RemoteQuotes>(STORE, '/quotes', reflects, (remote) => {
    if (remote.version === 0) return
    baseline = { quotes: remote.quotes, meta: remote.meta, log: remote.log, version: remote.version }
    show(baseline)
  })
}

function persist(next: Omit<State, 'version'>, request: { method: 'POST' | 'PUT'; path: string; body?: unknown | (() => Promise<unknown>) }): boolean {
  const refused = prepareWrite()
  if (refused) return false
  if (OFFLINE_PROTOTYPE) { show(next); baseline = JSON.parse(JSON.stringify(state)) as State; return true }
  const id = nextId(STORE)
  show(next)
  enqueue<RemoteQuotes>(STORE, id, request, '/quotes', {
    adopt: (saved) => {
      baseline = { quotes: saved.quotes, meta: saved.meta, log: saved.log, version: saved.version }
      if (latest(STORE, id)) show(baseline)
    },
    restore: (remote) => {
      const got = remote && remote.version > 0 ? { quotes: remote.quotes, meta: remote.meta, log: remote.log, version: remote.version } : JSON.parse(JSON.stringify(baseline)) as State
      baseline = got
      show(got)
    },
  })
  return true
}

const slim = (r: RowResult) => ({
  line: r.line, raw: r.raw, status: r.status, messages: r.messages, supplierId: r.supplier?.id, quote: r.quote,
  candidates: (r.candidates ?? []).map((s) => ({ id: s.id, name: s.name })),
})
function fileText(rows: RowResult[]): string {
  if (stagedRows && rows === stagedRows && stagedText) return stagedText
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r.raw)))]
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r.raw[k] ?? '')).join(','))].join('\n')
}
function bytesToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

// Re-loading a file replaces the supplier's quote rather than adding a second one, so a replay creates no duplicates.
// `source` is the original uploaded file. The rows are the parsed sheet; the bytes stored are the file itself.
export function commitQuotes(rows: RowResult[], file: string, by: string, source?: File) {
  const ok = rows.filter((r) => r.supplier && r.quote && r.status !== 'rejected')
  const at = new Date().toISOString()
  const quotes = { ...state.quotes }
  const meta = { ...state.meta }
  for (const r of ok) { quotes[r.supplier!.id] = r.quote!; meta[r.supplier!.id] = { file, loadedAt: at, by } }
  const next = { quotes, meta, log: [{ at, by, file, accepted: ok.length, rejected: rows.length - ok.length }, ...state.log].slice(0, 100) }
  const rowsOut = rows.map(slim)
  const body = source
    ? async () => ({ fileName: file, contentBase64: bytesToBase64(await source.arrayBuffer()), rows: rowsOut, mappingVersion: MAPPING_VERSION })
    : { fileName: file, text: fileText(rows), rows: rowsOut, mappingVersion: MAPPING_VERSION }
  if (!persist(next, { method: 'POST', path: '/quotes/commit', body })) return 0
  return ok.length
}
export function removeQuote(id: string, by: string) {
  const at = new Date().toISOString()
  const meta = { ...state.meta }; delete meta[id]
  const next = { quotes: { ...state.quotes, [id]: null }, meta, log: [{ at, by, file: '–', accepted: 0, rejected: 0, note: `Removed the quote for ${id}; price falls back to the indicative reference` }, ...state.log].slice(0, 100) }
  persist(next, { method: 'POST', path: '/quotes/remove', body: { id } })
}
export function resetQuotes(by: string) {
  const next = { quotes: {}, meta: {}, log: [{ at: new Date().toISOString(), by, file: '–', accepted: 0, rejected: 0, note: 'Reset to the preloaded representative sample' }, ...state.log].slice(0, 100) }
  persist(next, { method: 'POST', path: '/quotes/reset' })
}
