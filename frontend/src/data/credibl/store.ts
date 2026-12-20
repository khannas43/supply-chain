// C-01 and C-02 answers: bundled samples in the demo builds, stored backend answers everywhere else. No silent fallback to samples.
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
}

const cache = new Map<string, StoredAnswer>()
let ready = false
let missing: string | null = null
const modes: Record<string, string> = { c01: 'sample', c02: 'sample', health: 'sample' }

const k = (path: string, paramsKey = '') => `${path}?${paramsKey}`

export const crediblReady = () => ready
export const crediblMissing = () => missing
export const crediblMode = (product: 'c01' | 'c02' | 'health') => modes[product] ?? 'sample'
export const isLive = (product: 'c01' | 'c02' | 'health') => crediblMode(product) === 'live'

/** Short honest label: Sample while answers are replayed or bundled; Real only for http (mode live). */
export function crediblBadge(product: 'C-01' | 'C-02' | 'C-01, C-02' | 'answers'): string {
  const live = product === 'C-01' ? isLive('c01') : product === 'C-02' ? isLive('c02') : isLive('c01') && isLive('c02')
  if (product === 'answers') return live ? 'Real answers' : 'Sample answers'
  if (product === 'C-01') return live ? 'Real: C-01' : 'Sample: C-01'
  if (product === 'C-02') return live ? 'Real data: C-02' : 'Sample data: C-02'
  return live ? 'Real: C-01, C-02' : 'Sample: C-01, C-02'
}

function put(path: string, paramsKey: string, env: Envelope<unknown>, mode: string, extra: Partial<StoredAnswer> = {}) {
  cache.set(k(path, paramsKey), { ...env, mode, path, params_key: paramsKey, ...extra })
}

function fromSample(name: string, path: string, paramsKey: string, product: 'c01' | 'c02' | 'health') {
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
}

function take(rows: StoredAnswer[], product: 'c01' | 'c02' | 'health') {
  if (!rows.length) throw new CrediblMissing(product === 'c01' ? 'C-01' : product === 'c02' ? 'C-02' : 'health')
  modes[product] = rows[0].mode
  for (const r of rows) {
    const meta = (r.meta ?? {}) as Meta
    put(r.path, r.params_key ?? '', { data: r.data, meta }, r.mode, { fetched_at: r.fetched_at, dataset_version: r.dataset_version, stale: r.stale, degraded: r.degraded })
  }
}

export function answer(path: string, paramsKey = ''): StoredAnswer {
  const v = cache.get(k(path, paramsKey)) ?? [...cache.values()].find((x) => x.path === path && (!paramsKey || x.params_key === paramsKey))
  if (!v) {
    const product = path.includes('/forms') || path.includes('/versions') || path === C || path === '/v1/commodities' ? 'C-01' : path === '/v1/health' ? 'health' : 'C-02'
    throw new CrediblMissing(product)
  }
  return v
}

export async function hydrateCredibl(): Promise<void> {
  cache.clear()
  missing = null
  ready = false
  try {
    if (STANDALONE) hydrateSamples()
    else {
      const [c01, c02, health] = await Promise.all([
        api.get<StoredAnswer[]>('/credibl/answers/c01'),
        api.get<StoredAnswer[]>('/credibl/answers/c02'),
        api.get<StoredAnswer>('/credibl/health'),
      ])
      take(c01, 'c01')
      take(c02, 'c02')
      take([health], 'health')
    }
    ready = true
  } catch (e) {
    missing = e instanceof CrediblMissing ? e.product : ((e as { status?: number }).status === 404 ? 'C-01' : 'C-02')
    ready = true
    if (STANDALONE) throw e
  }
}

export function resetCredibl() {
  cache.clear()
  ready = false
  missing = null
}

// Demo builds have the samples in the bundle: fill the cache before packs and scores read C-01 at import.
if (STANDALONE) hydrateSamples()
