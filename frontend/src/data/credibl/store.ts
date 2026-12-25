// Credibl answers: bundled samples in the demo builds, stored backend answers everywhere else. No silent fallback to samples.
import { api } from '../../api/client'
import { STANDALONE } from '../../api/standalone'
import { type Envelope, type Meta, sample } from './envelope'

export const C = '/v1/commodities/tungsten'

export class CrediblMissing extends Error {
  constructor(readonly product: string) {
    super(`No Credibl answer stored yet (${product})`)
  }
}

export interface StoredAnswer extends Envelope<unknown> {
  mode: string
  path: string
  params_key: string
  fetched_at?: string
  dataset_version?: string | null
  stale?: boolean
  degraded?: boolean
  /** Named on first load without its rows (C-03 partner lists): fetched when a screen asks. `rows` is how many it holds. */
  lazy?: boolean
  rows?: number
}

type ProductKey = 'c01' | 'c02' | 'c03' | 'c04' | 'c05' | 'c07' | 'c08' | 'c09' | 'c11' | 'c12' | 'health'

const cache = new Map<string, StoredAnswer>()
let ready = false
let missing: string | null = null
const modes: Record<string, string> = { c01: 'sample', c02: 'sample', c03: 'sample', c04: 'sample', c05: 'sample', c07: 'sample', c08: 'sample', c09: 'sample', c11: 'sample', c12: 'sample', health: 'sample' }
// Products whose stored answers reached this browser. C-09 is optional: it is absent in the demo builds and until its switch is on.
const present = new Set<ProductKey>()
export const crediblPresent = (product: ProductKey) => present.has(product)

const k = (path: string, paramsKey = '') => `${path}?${paramsKey}`

export const crediblReady = () => ready
export const crediblMissing = () => missing
export const crediblMode = (product: ProductKey) => modes[product] ?? 'sample'

// Which Credibl account the live answers came from (the server says so in the answer meta), and whether the server sends C-07 numbers.
const envs: Record<string, string> = {}
let c07On = false
/** True only when the server was started with C07_SHOW_NUMBERS=true. Credibl asked for bands only (23 Dec). Never true in the demo builds. */
export const crediblC07Numbers = () => c07On
/** The word for live answers: Sandbox until production credentials are in use. */
const liveWord = (product: ProductKey) => (envs[product] === 'production' ? 'Production' : 'Sandbox')
export const isLive = (product: ProductKey) => crediblMode(product) === 'live'
/** What a product's answers on this screen are: Sandbox or Production (live answers, by the account they came from) or Sample (replayed or bundled). Accepts "C-05" or "c05". */
export function crediblWord(product: string): 'Sandbox' | 'Production' | 'Sample' {
  const key = product.toLowerCase().replace('-', '') as ProductKey
  return isLive(key) ? liveWord(key) : 'Sample'
}
/** Whether a product's answers are in this browser. C-01 to C-07 always are; C-08, C-09, C-11 and C-12 only when stored (absent in the demo builds and while their switch is off). */
export const crediblHas = (product: string): boolean => {
  const key = product.toLowerCase().replace('-', '') as ProductKey
  return ['c08', 'c09', 'c11', 'c12'].includes(key) ? present.has(key) : true
}

const PRODUCT_OF: Record<string, ProductKey> = { 'C-01': 'c01', 'C-02': 'c02', 'C-03': 'c03', 'C-04': 'c04', 'C-05': 'c05', 'C-07': 'c07', 'C-09': 'c09' }

/** Short honest label: Sample while answers are replayed or bundled; Sandbox or Production for http (mode live). Never "Real". */
export function crediblBadge(product: 'C-01' | 'C-02' | 'C-03' | 'C-04' | 'C-05' | 'C-07' | 'C-09' | 'C-01, C-02' | 'answers'): string {
  if (product === 'answers') {
    const live = (['c01', 'c02', 'c03', 'c04', 'c05', 'c07'] as ProductKey[]).every(isLive)
    return live ? `${liveWord('c01')} answers` : 'Sample answers'
  }
  if (product === 'C-01, C-02') return isLive('c01') && isLive('c02') ? `${liveWord('c01')}: C-01, C-02` : 'Sample: C-01, C-02'
  const key = PRODUCT_OF[product]
  const live = isLive(key)
  if (product === 'C-01') return live ? `${liveWord(key)}: C-01` : 'Sample: C-01'
  return live ? `${liveWord(key)} data: ${product}` : `Sample data: ${product}`
}

function put(path: string, paramsKey: string, env: Envelope<unknown>, mode: string, extra: Partial<StoredAnswer> = {}) {
  cache.set(k(path, paramsKey), { ...env, mode, path, params_key: paramsKey, ...extra })
}

function fromSample(name: string, path: string, paramsKey: string, product: ProductKey) {
  const env = sample(name) as Envelope<unknown>
  put(path, paramsKey, env, 'sample')
  modes[product] = 'sample'
}

function hydrateSamples() {
  fromSample('c01-06-get-form-apt', `${C}/forms/apt`, '', 'c01')
  fromSample('c01-03-list-versions', `${C}/versions`, '', 'c01')
  fromSample('c01-09-version-checks', `${C}/versions/1.0.0/checks`, '', 'c01')
  fromSample('c02-01-countries-2025', `${C}/countries`, 'year=2025', 'c02')
  fromSample('c02-01-countries-2021', `${C}/countries`, 'year=2021', 'c02')
  fromSample('c02-05-reserves', `${C}/reserves`, '', 'c02')
  fromSample('c02-04-concentration-2021-2025', `${C}/concentration`, 'from=2021&to=2025', 'c02')
  fromSample('c02-06-editions', `${C}/editions`, '', 'c02')
  fromSample('c02-03-production-2021-2025', `${C}/production`, 'from=2021&to=2025', 'c02')
  fromSample('health', '/v1/health', '', 'health')
  fromSample('c03-01-partners-US-imports-apt-2025', `${C}/trade/countries/US/partners`, 'direction=imports&product=apt&year=2025', 'c03')
  fromSample('c03-01b-partners-CN-imports-concentrate-2025', `${C}/trade/countries/CN/partners`, 'direction=imports&product=concentrate&year=2025', 'c03')
  fromSample('c03-03-dependency-apt-2025-source-CN', `${C}/trade/dependency`, 'product=apt&source=CN&year=2025', 'c03')
  fromSample('c03-05-coverage-CN', `${C}/trade/coverage`, 'country=CN', 'c03')
  fromSample('c04-01-list-series', `${C}/prices`, '', 'c04')
  fromSample('c04-02-months-ferro-tungsten', `${C}/prices/eu_import_uv_ferro_tungsten`, 'from=2026-07&to=2026-09', 'c04')
  fromSample('c04-02b-months-tungstates-thin-trade', `${C}/prices/eu_import_uv_tungstates`, 'from=2025-10&to=2025-12', 'c04')
  fromSample('c04-03-volatility-ferro-tungsten', `${C}/prices/eu_import_uv_ferro_tungsten/volatility`, 'to=2026-09', 'c04')
  fromSample('c04-03b-volatility-benchmark-not-covered', `${C}/prices/apt_cif_rotterdam_baltimore/volatility`, '', 'c04')
  fromSample('c05-01-list-assets', `${C}/sites`, '', 'c05')
  fromSample('c05-03-summary', `${C}/sites/summary`, '', 'c05')
  fromSample('c05-02-site-gb-hemerdon', `${C}/sites/gb-hemerdon`, '', 'c05')
  fromSample('c05-02-site-kr-sangdong', `${C}/sites/kr-sangdong`, '', 'c05')
  fromSample('c05-02-site-cn-shizhuyuan', `${C}/sites/cn-shizhuyuan`, '', 'c05')
  fromSample('c05-02-site-vn-nui-phao-refinery', `${C}/sites/vn-nui-phao-refinery`, '', 'c05')
  fromSample('c07-01-country-scores', `${C}/scores/countries`, '', 'c07')
  fromSample('c07-06-methodology', `${C}/scores/methodology`, '', 'c07')
  fromSample('c07-03-producer-scores', `${C}/scores/producers`, '', 'c07')
  fromSample('c07-05-history-country-CN', `${C}/scores/history`, 'subject=country:CN', 'c07')
  fromSample('c07-05-history-country-RU', `${C}/scores/history`, 'subject=country:RU', 'c07')
  fromSample('c07-04-producer-gb-hemerdon', `${C}/scores/producers/gb-hemerdon`, '', 'c07')
  fromSample('c07-04-producer-cn-xinglukeng', `${C}/scores/producers/cn-xinglukeng`, '', 'c07')
  fromSample('c07-02-country-CN', `${C}/scores/countries/CN`, '', 'c07')
  fromSample('c07-02-country-RU', `${C}/scores/countries/RU`, '', 'c07')
  fromSample('c07-02-country-KR', `${C}/scores/countries/KR`, '', 'c07')
}

const LABEL: Record<ProductKey, string> = { c01: 'C-01', c02: 'C-02', c03: 'C-03', c04: 'C-04', c05: 'C-05', c07: 'C-07', c08: 'C-08', c09: 'C-09', c11: 'C-11', c12: 'C-12', health: 'health' }

function take(rows: StoredAnswer[], product: ProductKey) {
  if (!rows.length) throw new CrediblMissing(LABEL[product])
  // A leftover sample key from an earlier plan must not label a live product Sample.
  modes[product] = rows.some((r) => r.mode === 'live') ? 'live' : rows[0].mode
  present.add(product)
  for (const r of rows) {
    const meta = (r.meta ?? {}) as Meta & { environment?: string; c07_numbers?: boolean }
    if (meta.environment) envs[product] = meta.environment
    if (meta.c07_numbers !== undefined) c07On = meta.c07_numbers === true
    put(r.path, r.params_key ?? '', { data: r.data, meta }, r.mode, { fetched_at: r.fetched_at, dataset_version: r.dataset_version, stale: r.stale, degraded: r.degraded, lazy: r.lazy, rows: r.rows })
  }
}

function productOf(path: string): string {
  if (path.includes('/forms') || path.includes('/versions') || path.includes('/convert') || path === C || path === '/v1/commodities') return 'C-01'
  if (path === '/v1/health') return 'health'
  if (path.includes('/trade')) return 'C-03'
  if (path.includes('/prices')) return 'C-04'
  if (path.includes('/entities')) return 'C-09'
  if (path.includes('/export-controls')) return 'C-08'
  if (path.includes('/sea-routes')) return 'C-11'
  if (path.includes('/site-hazards')) return 'C-12'
  if (path.includes('/sites') || path.includes('/publications')) return 'C-05'
  if (path.includes('/scores')) return 'C-07'
  return 'C-02'
}

function newest(rows: StoredAnswer[]): StoredAnswer {
  return [...rows].sort((a, b) => (b.params_key ?? '').localeCompare(a.params_key ?? ''))[0]
}

export function answer(path: string, paramsKey = ''): StoredAnswer {
  const exact = cache.get(k(path, paramsKey))
  const same = [...cache.values()].filter((x) => x.path === path)
  const live = same.filter((x) => x.mode === 'live')
  // A leftover sample pin must not hide the live answer stored for that path.
  if (live.length && exact?.mode !== 'live') {
    const keyed = paramsKey ? live.find((x) => x.params_key === paramsKey) : undefined
    if (keyed) return keyed
    if (live.length === 1) return live[0]
    return newest(live)
  }
  if (exact) return exact
  const keyed = paramsKey ? same.find((x) => x.params_key === paramsKey) : undefined
  if (keyed) return keyed
  // Replay stores the plan limit on the key (for example dependency limit=8). One stored answer for the path is that question.
  if (same.length === 1) return same[0]
  // Loaders that pin a sample year or month read the stored live answer for that path when the pinned key is absent.
  if (paramsKey && same.length > 1) return newest(same)
  throw new CrediblMissing(productOf(path))
}

/** The credit lines an export must carry for the Credibl data it rests on (D-01): that the data is Credibl's, and the attribution each source asks for.
 * `products` limits it to those products (such as "C-03"); empty means every stored product. Sorted, one line each, nothing invented: a source with no attribution adds none. */
export function creditLines(products: string[] = []): string[] {
  const wanted = new Set(products)
  const lines = new Set<string>()
  const seen = new Set<string>()
  for (const a of cache.values()) {
    const product = productOf(a.path)
    if (product === 'health' || (wanted.size && !wanted.has(product))) continue
    seen.add(product)
    for (const src of (a.meta?.sources ?? []) as { attribution?: string | null }[]) {
      const t = (src.attribution ?? '').trim()
      if (t) lines.add(t)
    }
  }
  if (!seen.size) return []
  const words = new Set([...seen].map((p) => crediblWord(p)))
  return [`Data supplied by Credibl (${[...words].join(', ')})`, ...[...lines].sort((x, y) => x.localeCompare(y))]
}

/** Every stored answer at this exact path, whatever its parameters (the entity list is stored once per question). */
export const answersAt = (path: string): StoredAnswer[] => [...cache.values()].filter((x) => x.path === path)
/** Every stored answer whose path passes the test. */
export const answersWhere = (test: (path: string) => boolean): StoredAnswer[] => [...cache.values()].filter((x) => test(x.path))

export function answerOrNull(path: string, paramsKey = ''): StoredAnswer | null {
  try { return answer(path, paramsKey) } catch { return null }
}

/** C-09 is optional and large (every company with its screening), so it loads after first paint, not in the batch the first screen waits for.
 * When it is not stored (its switch is off, or a demo build) nothing is shown for it and nothing breaks. Returns true when it is now present. */
export async function loadC09(): Promise<boolean> {
  if (STANDALONE) return crediblPresent('c09')
  try {
    const rows = await api.get<StoredAnswer[]>('/credibl/answers/c09')
    if (!rows.length) return false
    take(rows, 'c09')
    return true
  } catch { return false }
}

/** C-08 (export controls), C-11 (sea routes) and C-12 (site hazards) are optional like C-09: they load after first paint, and are absent in the demo builds
 * and until each product's switch is on. Each is read on its own, so one that fails does not hide the others. Returns the products now present. */
export async function loadExtras(): Promise<ProductKey[]> {
  if (STANDALONE) return []
  const got: ProductKey[] = []
  await Promise.all((['c08', 'c11', 'c12'] as const).map(async (product) => {
    try {
      const rows = await api.get<StoredAnswer[]>(`/credibl/answers/${product}`)
      if (rows.length) { take(rows, product); got.push(product) }
    } catch { /* not stored: nothing is shown for it */ }
  }))
  return got
}

const loading = new Map<string, Promise<boolean>>()
/** The full answers at one path, for a list the first load only named. True when they arrived. The demo builds hold everything already. */
export function loadAnswers(product: ProductKey, path: string): Promise<boolean> {
  if (STANDALONE) return Promise.resolve(false)
  let p = loading.get(path)
  if (!p) {
    p = api.get<StoredAnswer[]>(`/credibl/answers/${product}?path=${encodeURIComponent(path)}`)
      .then((rows) => { if (rows.length) take(rows, product); return rows.length > 0 }, () => false)
      .finally(() => loading.delete(path))
    loading.set(path, p)
  }
  return p
}

const hydrated: (() => void)[] = []
/** Run something each time the stored answers have been loaded (for example registering the Credibl producers as comparable records). */
export const onCrediblHydrated = (f: () => void) => { hydrated.push(f) }
const ranHooks = () => { for (const f of hydrated) { try { f() } catch { /* a hook never stops loading */ } } }

export async function hydrateCredibl(): Promise<void> {
  cache.clear()
  present.clear()
  missing = null
  ready = false
  try {
    if (STANDALONE) hydrateSamples()
    else {
      const [c01, c02, c03, c04, c05, c07, health] = await Promise.all([
        api.get<StoredAnswer[]>('/credibl/answers/c01'),
        api.get<StoredAnswer[]>('/credibl/answers/c02'),
        api.get<StoredAnswer[]>('/credibl/answers/c03'),
        api.get<StoredAnswer[]>('/credibl/answers/c04'),
        api.get<StoredAnswer[]>('/credibl/answers/c05'),
        api.get<StoredAnswer[]>('/credibl/answers/c07'),
        api.get<StoredAnswer>('/credibl/health'),
      ])
      take(c01, 'c01')
      take(c02, 'c02')
      take(c03, 'c03')
      take(c04, 'c04')
      take(c05, 'c05')
      take(c07, 'c07')
      take([health], 'health')
    }
    ready = true
    ranHooks()
  } catch (e) {
    missing = e instanceof CrediblMissing ? e.product : 'C-01'
    ready = true
    if (STANDALONE) throw e
  }
}

export function resetCredibl() {
  cache.clear()
  present.clear()
  ready = false
  missing = null
}

// Demo builds have the samples in the bundle: fill the cache before packs and scores read C-01 at import.
if (STANDALONE) hydrateSamples()
