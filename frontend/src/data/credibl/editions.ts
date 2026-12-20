// C-02 source editions and corrections. The editions list and the 2021 country list (where a newer USGS edition replaced earlier figures) are
// the supplier's answers. A correction is only ever shown where the supplier's own `corrected_from` says so; the editions list gives a count
// of corrections per edition and nothing about which figures they are, so no per-figure detail is shown for the other years.
import { type CFigure, type Envelope } from './envelope'
import { C, answer } from './store'

export interface EditionRow { edition: string; status: 'current' | 'superseded'; coversYears: number[]; releasedOn: string; loadedOn: string; corrections: number; checksum: string }
interface RawEdition { edition: string; status: 'current' | 'superseded'; covers_years: number[]; released_on: string; loaded_on: string; corrections: number; checksum: string }
interface CorrectedRow { country: string | null; name: string; residual: boolean; mined: CFigure; corrected_from: { edition: string; value: string } | null }

export interface EditionsAnswer { rows: EditionRow[]; inUse: string; coverage: { from: number; to: number } | null }
export function editions(): EditionsAnswer {
  const e = answer(`${C}/editions`) as Envelope<RawEdition[]>
  const rows = e.data.map((r): EditionRow => ({ edition: r.edition, status: r.status, coversYears: r.covers_years, releasedOn: r.released_on, loadedOn: r.loaded_on, corrections: r.corrections, checksum: r.checksum }))
  const cur = rows.find((r) => r.status === 'current')
  return { rows, inUse: (e.meta.edition as string | undefined) ?? cur?.edition ?? '', coverage: (e.meta.coverage as { from: number; to: number } | undefined) ?? null }
}

export interface CorrectionRow {
  code: string | null
  name: string
  year: number
  /** The figure now shown, and the release it comes from. */
  now: CFigure
  /** What the earlier edition said. A text value with its edition; null on either side reads "not reported", never 0. */
  was: { edition: string; value: string | null }
}

/** The figures a newer edition replaced, for one year. Only rows the supplier marks `corrected_from`. */
export function corrections(): { year: number; edition: string; rows: CorrectionRow[] } {
  const e = answer(`${C}/countries`, 'year=2021') as Envelope<CorrectedRow[]>
  const year = e.meta.year ?? 2021
  const rows = e.data.filter((r) => r.corrected_from).map((r): CorrectionRow => ({ code: r.country, name: r.name, year, now: r.mined, was: { edition: r.corrected_from!.edition, value: r.corrected_from!.value ?? null } }))
  return { year, edition: (e.meta.edition as string) ?? '', rows }
}
export const correctionFor = (code: string) => corrections().rows.find((r) => r.code === code) ?? null
