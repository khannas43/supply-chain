// The shape of an answer from the data supplier's API (draft v1), and the loader for the sample answers that stand in for the sandbox.
// Every answer is { data, meta }. A figure is an object, numbers are text, and a missing figure is null with a missing_reason, never 0.
// The sample files are copied in by scripts/sync-credibl-samples.sh and are not committed.
import type { DisplayClass } from '../figure'

export interface SourceBlock {
  id: string
  name: string
  release?: string | null
  as_of?: string | null
  published_at?: string | null
  retrieved_at?: string | null
  refresh: string | null
  licence: string | null
  display: DisplayClass
  attribution: string | null
}

/** One figure as the supplier sends it. */
export interface CFigure {
  /** A decimal as text, or null when the figure is missing. */
  value: string | null
  unit?: string
  method: 'reported' | 'estimated' | 'derived' | 'backfilled' | null
  /** Null until a scale is agreed. The registry proposes its own text scale. */
  confidence: string | null
  source: SourceBlock | null
  stale: boolean
  missing_reason?: string
  formula?: string
  formula_version?: string
  /** Money carries currency and per instead of a unit. */
  currency?: string
  per?: string | null
  /** C-03: the country whose report a built-from-partners figure rests on. */
  reported_by?: string
}

export interface MetaSource {
  id: string; name: string; state: string; stale: boolean; licence: string; display: DisplayClass
  latest_release?: string | null; latest_release_date?: string | null; refresh?: string | null; attribution?: string | null; detail?: string | null
}

export interface Meta {
  commodity?: string
  dataset_version: string
  methodology_version?: string | null
  coverage?: { from: number; to: number } | null
  unavailable_reason: string | null
  stale: boolean
  degraded: boolean
  sources: MetaSource[]
  year?: number
  release?: string
  month?: string
  edition?: string
  unit?: string
}

export interface Envelope<T> { data: T; meta: Meta }

import { STANDALONE } from '../../api/standalone'

// Bundled samples load only in the demo builds. The non-demo bundle must not contain a sample file.
const files: Record<string, unknown> = STANDALONE
  ? (import.meta.glob('./samples/*.json', { eager: true, import: 'default' }) as Record<string, unknown>)
  : {}

/** The sample answer in samples/<name>.json. It stops with a message that says what to run when the copy is missing. */
export function sample(name: string): unknown {
  const v = files[`./samples/${name}.json`]
  if (v === undefined) throw new Error(`The sample file ${name}.json is missing. Run scripts/sync-credibl-samples.sh from the repository root.`)
  return v
}

/** Why a figure is missing, in words. A missing figure is never shown as zero. */
export const MISSING_REASON: Record<string, string> = {
  not_available: 'Not available: the source prints NA',
  withheld: 'Withheld by the source',
  in_other_countries: 'Grouped under “Other countries” by the source',
  not_applicable: 'Not applicable',
  not_covered: 'Not covered yet',
  weight_not_reported: 'The source gives no weight',
  partner_withheld: 'The country did not name its source',
  not_reported: 'The country has not reported',
  none_reported: 'Reported, but nothing under the code',
  not_disclosed: 'The company does not publish it',
  unclear_in_source: 'Published without a unit or basis',
  licence_restricted: 'The licence does not let us show it',
  not_yet_collected: 'Not collected yet',
  thin_trade: 'Too little trade to price',
  insufficient_data: 'Too few indicators',
  not_yet_published: 'Credibl has not published this year yet',
}
export const missingText = (reason: string | undefined) => (reason && MISSING_REASON[reason]) || (reason ? reason.replace(/_/g, ' ') : 'Not reported')
