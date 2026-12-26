// Which dataset version each product answered with, its checksum and its check results. REAL for C-01 (versions and checks, in the sandbox) and for
// C-02 (the health check). The other products give a dataset version in every answer but have no checks endpoint in the draft, and say so.
import { PRODUCTS, isDelivered } from '../products'
import { type Envelope } from './envelope'
import { reserveYears } from './supply'
import { importDependency } from './trade'
import { priceSeries } from './price'
import { countryRisks, methodologyRecord } from './risk'
import { C, answer, answerOrNull } from './store'
import { connection } from './extras'
import { c09Present, datasetVersion as c09Dataset, listsChecked } from './c09'

interface VersionRow { version: string; status: string; checksum: string; published_on: string; change_note: string | null }
interface ChecksData { version: string; status: 'unknown' | 'ok' | 'needs_review'; last_checked: string | null; findings: { [k: string]: unknown }[] }
interface HealthProduct { product: string; current: { dataset_version: string; number: number; published_on: string } | null; waiting_candidate: { dataset_version?: string; [k: string]: unknown } | null; sources: { id: string; latest_release: string | null; latest_release_date: string | null; stale: boolean; state: string }[] }

/** What a check says, in words. "unknown" means the check has not run: that is not a pass. */
export const CHECK_LABEL: Record<ChecksData['status'], string> = { unknown: 'Not yet checked', ok: 'Checked: no findings', needs_review: 'Needs review' }
export const SOURCE_STATE_LABEL: Record<string, string> = { ok: 'OK', stale: 'Stale', failed: 'Failed', rejected: 'Newer release rejected', awaiting_approval: 'Newer release being checked', unknown: 'Unknown' }
/** Health source ids for products that are published and have no reader yet. */
export const HEALTH_SOURCE_NAME: Record<string, string> = {
  us_csl: 'US CSL', uk_sanctions_list: 'UK', eu_fsf: 'EU FSF',
  thinkhazard: 'ThinkHazard', wri_aqueduct: 'WRI Aqueduct', credibl_hazard_areas: 'Credibl hazard areas',
}
const PUBLISHED_NO_READER = 'Published, no reader yet (API documents awaited)'
const HEALTH_ONLY: Record<string, string> = { 'C-09': 'c09_entities', 'C-12': 'c12_site_hazard' }

export interface CheckResult { status: ChecksData['status']; label: string; lastChecked: string | null; findings: number }
export interface DatasetRow {
  product: string
  name: string
  /** The dataset version the supplier's answers quote, or null when the product is not delivered. */
  dataset: string | null
  version: string | null
  publishedOn: string | null
  checksum: string | null
  /** C-01 only: the draft has a checks endpoint for it and for no other product. */
  checks: CheckResult | null
  sources: { id: string; release: string | null; releaseDate: string | null; stale: boolean; state: string }[]
  waitingCandidate: string | null
  delivered: boolean
  /** Why a field is empty, in words: never a blank, never 0. */
  note: string | null
}

export const shortChecksum = (c: string | null) => (c ? c.replace(/^sha256:/, '').slice(0, 12) + '…' : null)

export function datasetRows(): DatasetRow[] {
  const c01 = (answer(`${C}/versions`) as Envelope<VersionRow[]>)
  const cur = c01.data.find((v) => v.status === 'current') ?? c01.data[0]
  const checksPath = `${C}/versions/${cur.version}/checks`
  const chk = (answer(checksPath) as Envelope<ChecksData>).data
  const health = ((answer('/v1/health') as Envelope<{ products: HealthProduct[] }>).data.products)
  const hp = (id: string) => health.find((h) => h.product.startsWith(id))
  const fromHealth = (id: string) => { const h = hp(id); return h ? { sources: h.sources.map((s) => ({ id: s.id, release: s.latest_release, releaseDate: s.latest_release_date, stale: s.stale, state: s.state })), waiting: h.waiting_candidate ? String(h.waiting_candidate.dataset_version ?? 'a newer version') : null } : null }
  const meta: Record<string, { dataset: string; releaseDate?: string }> = {
    'C-02': { dataset: reserveYears().meta.dataset_version, releaseDate: hp('c02')?.current?.published_on },
    'C-03': { dataset: importDependency().meta.dataset_version },
    'C-04': { dataset: priceSeries()[0].meta.dataset_version },
    'C-05': { dataset: (answer(`${C}/sites`) as Envelope<unknown>).meta.dataset_version },
    'C-07': { dataset: countryRisks().meta.dataset_version },
  }
  return PRODUCTS.map((p): DatasetRow => {
    const base = { product: p.id, name: p.name, delivered: isDelivered(p.id), checks: null, sources: [], waitingCandidate: null }
    const extra = p.id === 'C-08' ? 'c08' : p.id === 'C-11' ? 'c11' : p.id === 'C-12' ? 'c12' : null
    const conn = extra ? connection(extra) : null
    if (extra && conn) {
      // Connected: its answers are stored. Each source is listed with the release it was read from; a stale source says so.
      return { ...base, delivered: true, dataset: conn.dataset, version: conn.version, publishedOn: conn.publishedOn, checksum: null,
        sources: conn.sources.map((x) => ({ id: x.id, release: x.release, releaseDate: x.releaseDate, stale: x.stale, state: x.state })),
        note: `Method ${conn.methodology ?? 'not stated'}: proposed by Credibl, not yet confirmed` }
    }
    if (p.id === 'C-09' && c09Present()) {
      // Connected: its answers are stored. The three lists it screens against are listed with the date of the release each was checked against.
      const lists = listsChecked()
      const dv = c09Dataset()
      return { ...base, delivered: true, dataset: dv, version: dv?.split('@')[1] ?? null, publishedOn: lists.map((l) => l.releaseDate).filter((d): d is string => !!d).sort().pop() ?? null, checksum: null,
        sources: lists.map((l) => ({ id: l.id, release: l.label, releaseDate: l.releaseDate, stale: l.stale, state: l.stale ? 'stale' : 'ok' })), note: null }
    }
    if (!isDelivered(p.id)) {
      const healthId = HEALTH_ONLY[p.id]
      const listed = healthId ? health.find((h) => h.product === healthId) : undefined
      if (listed) {
        return { ...base, dataset: null, version: null, publishedOn: listed.current?.published_on ?? null, checksum: null,
          sources: listed.sources.map((s) => ({ id: s.id, release: s.latest_release, releaseDate: s.latest_release_date, stale: s.stale, state: s.state })),
          note: PUBLISHED_NO_READER }
      }
      return { ...base, dataset: null, version: null, publishedOn: null, checksum: null, note: 'Not delivered' }
    }
    if (p.id === 'C-01') {
      return { ...base, dataset: c01.meta.dataset_version, version: cur.version, publishedOn: cur.published_on, checksum: cur.checksum, note: null,
        checks: { status: chk.status, label: CHECK_LABEL[chk.status], lastChecked: chk.last_checked, findings: chk.findings.length } }
    }
    const m = meta[p.id]
    const h = fromHealth(p.id.replace('-', '').toLowerCase())
    return { ...base, dataset: m?.dataset ?? null, version: m?.dataset.split('@')[1] ?? null, publishedOn: m?.releaseDate ?? null, checksum: null,
      sources: h?.sources ?? [], waitingCandidate: h?.waiting ?? null,
      note: m ? (h ? null : 'Not in the health sample') : 'No sample answer for this product' }
  })
}
export const datasetRow = (product: string) => datasetRows().find((r) => r.product === product) ?? null

const FETCH_PATH: Record<string, [string, string]> = {
  'C-01': [`${C}/versions`, ''],
  'C-02': [`${C}/reserves`, ''],
  'C-03': [`${C}/trade/coverage`, 'country=CN'],
  'C-04': [`${C}/prices`, ''],
  'C-05': [`${C}/sites`, ''],
  'C-07': [`${C}/scores/countries`, ''],
  'C-09': [`${C}/entities`, ''],
  'C-08': [`${C}/export-controls/measures`, ''],
  'C-11': [`${C}/sea-routes/lanes`, ''],
  'C-12': [`${C}/site-hazards`, ''],
}

export interface CrediblVersionStamp {
  product: string
  dataset: string | null
  fetchedAt: string | null
  methodology?: string | null
  /** C-07 only: each country score's revision, and the data versions the scores were built from (meta.inputs). Credibl no longer sends computed_at. */
  revisions?: Record<string, number>
  inputs?: Record<string, string | null>
  /** C-08, C-11 and C-12: what the screens showed for each supplier considered when the pack was built. */
  shown?: string[]
  /** Their methodologies are "proposed" by Credibl: recorded as stated. */
  stated?: string
}

function c07Basis(): { revisions: Record<string, number>; inputs: Record<string, string | null> } {
  const set = countryRisks()
  const revisions: Record<string, number> = {}
  for (const r of set.rows) if (r.revision != null) revisions[r.code] = r.revision
  return { revisions, inputs: { ...((set.meta as { inputs?: Record<string, string | null> | null }).inputs ?? {}) } }
}

/** Snapshot of every delivered product that has a stored answer, for an issued pack. Never re-read on Open. */
export function crediblStamp(shown: Partial<Record<string, string[]>> = {}): CrediblVersionStamp[] {
  try {
    return datasetRows().filter((r) => r.delivered && r.dataset).map((r) => {
      const a = FETCH_PATH[r.product] ? answerOrNull(...FETCH_PATH[r.product]) : null
      return {
        product: r.product,
        dataset: r.dataset,
        fetchedAt: a?.fetched_at ?? null,
        methodology: r.product === 'C-07' ? methodologyRecord().version : undefined,
        ...(r.product === 'C-07' ? c07Basis() : {}),
        ...(shown[r.product] ? { shown: shown[r.product], stated: r.note ?? undefined } : {}),
      }
    })
  } catch {
    return []
  }
}

/** What the stored answers say about a product's age: the date its data is from, when it was fetched, and whether Credibl marks it stale. Null when nothing is stored. */
export function storedStamp(product: string): { asOf: string | null; fetched: string | null; stale: boolean } | null {
  const r = datasetRow(product)
  const a = FETCH_PATH[product] ? answerOrNull(...FETCH_PATH[product]) : null
  if (!r?.dataset) return null
  const dates = r.sources.map((s) => s.releaseDate).filter((d): d is string => !!d).sort()
  // the date of the newest source behind the answer; the dataset's own publication date only when no source is listed
  return { asOf: dates.pop() ?? r.publishedOn, fetched: a?.fetched_at ?? null, stale: !!a?.stale || r.sources.some((s) => s.stale) }
}

/** The one line a screen or pack states about the data it rests on. Full text: no abbreviation. */
export function evidenceText(products: string[]): string {
  return products.map((id) => {
    const r = datasetRow(id)
    if (!r || !r.dataset) return `${id}: not delivered`
    return [`${id} ${r.dataset}`, r.checksum ? `checksum ${r.checksum}` : null, r.checks ? `checks: ${r.checks.label.toLowerCase()}${r.checks.lastChecked ? `, last checked ${r.checks.lastChecked}` : ', never run'}` : null].filter(Boolean).join(', ')
  }).join('; ')
}
