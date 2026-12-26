import { useState } from 'react'
import { createPortal } from 'react-dom'
import { DataTable } from '../components/DataTable'
import { Drawer } from './parts'
import { isC07Derived, useC07Numbers } from './c07'
import {
  CHINA_DEP, CONFIG, DIMS, METRICS, RATING_LABEL, coverageOf, dashboardRatings, excludedByBasis, headline, metricDim, metricScore, quoteOf, ratingOf,
  type Dim, type Rating, type Scenario, type Supplier,
} from './data'

// Why a rating is what it is, in plain words, from the drivers the scoring already has. Words only: a number is shown only where the
// reader's role already sees it on that screen (World Monitor, C-07, figures follow the licence-tier rule in c07.ts; our own scores are shown as they are today).

const shortWord = (s: string) => s.replace(/\.$/, '').toLowerCase()
const RISK_DIMS = DIMS.filter((d) => d.id !== 'price')
const dimWord = (d: Dim) => (DIMS.find((x) => x.id === d)?.label ?? d).toLowerCase()
/** A metric's name without its bracketed explanation, in lower case. */
export const metricWord = (label: string) => label.replace(/\s*\(.*\)\s*$/, '').toLowerCase()

/** The metric in a dimension that pulls the rating down the most (highest score), with the counts of metrics that have data. */
export function dimDriver(s: Supplier, dim: Dim, sc?: Scenario) {
  const ms = METRICS.filter((m) => metricDim(m) === dim && !excludedByBasis(m))
  const scored = ms.map((m) => ({ m, v: metricScore(s, m.id, sc) })).filter((x): x is { m: (typeof ms)[number]; v: number } => x.v != null)
  const top = scored.reduce<(typeof scored)[number] | null>((a, b) => (a == null || b.v > a.v ? b : a), null)
  return { driver: top ? metricWord(top.m.label) : null, withData: scored.length, total: ms.length }
}

/** One short line for one dimension's rating: what drives it and how much of it has data. */
export function dimWhy(s: Supplier, dim: Dim, full = true, sc?: Scenario): string {
  const d = dimDriver(s, dim, sc)
  if (d.driver == null) return `No rating: ${d.withData} of ${d.total} metrics have data.`
  return full ? `Driven by ${d.driver}; ${d.withData} of ${d.total} metrics have data.` : `Driven by ${d.driver}.`
}

/** What drives the price dimension, in words: it is scored from the landed cost of the requirement, against the price reference. */
export const priceWhy = (s: Supplier) => (quoteOf(s) ? 'Driven by landed cost: the supplier\u2019s quote (price, freight, tariff and handling) against the price reference.' : 'No quote: priced from the price reference, so the figure is indicative.')

/** The one-line reason for a supplier's headline rating. */
export function supplierWhy(s: Supplier): { rating: Rating; line: string; worstDim: Dim | null } {
  const rating = headline(s)
  const c = coverageOf(s)
  if (rating === 'insufficient') return { rating, line: `No rating: ${c.withData} of ${c.applicable} metrics have data; at least ${Math.round(CONFIG.minCoverage * 100)}% are needed.`, worstDim: null }
  const rs = dashboardRatings(s)
  if (RISK_DIMS.every((d) => rs[d.id as keyof typeof rs] === 'unknown')) return { rating: 'unknown', line: `No rating: no risk dimension has data (${c.withData} of ${c.applicable} metrics).`, worstDim: null }
  // the dimension that sets the headline: the worst rating; among equals, the one with the highest average score
  const order: Record<string, number> = { green: 0, amber: 1, red: 2 }
  const withScore = RISK_DIMS.map((d) => ({ d: d.id, r: rs[d.id as keyof typeof rs], v: dimDriverScore(s, d.id) })).filter((x) => order[x.r] != null)
  const worstDim = withScore.reduce((a, b) => (order[b.r] > order[a.r] || (order[b.r] === order[a.r] && b.v > a.v) ? b : a)).d
  if (rating === 'green') return { rating, line: `Green because all three risk dimensions are green; ${c.withData} of ${c.applicable} metrics have data.`, worstDim }
  const d = dimDriver(s, worstDim)
  return { rating, line: `${RATING_LABEL[rating]} because ${dimWord(worstDim)} is the worst dimension${d.driver ? `, driven by ${d.driver}` : ''}; ${c.withData} of ${c.applicable} metrics have data.`, worstDim }
}
const dimDriverScore = (s: Supplier, dim: Dim) => {
  const vs = METRICS.filter((m) => metricDim(m) === dim && !excludedByBasis(m)).map((m) => metricScore(s, m.id)).filter((x): x is number => x != null)
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : 0
}

/** The one-line reason for an overall (weighted) rating, from the four dimension scores. Works on a frozen pack too (it needs only the scores). */
export function overallWhy(dims: Record<Dim, number | null>, overall: number | null): string {
  const r = ratingOf(overall)
  if (overall == null) return 'No rating: the overall result needs a score in every dimension.'
  const have = DIMS.filter((d) => dims[d.id] != null)
  const best = have.reduce((a, b) => (dims[b.id]! < dims[a.id]! ? b : a))
  const worstD = have.reduce((a, b) => (dims[b.id]! > dims[a.id]! ? b : a))
  const band = r === 'green' ? 'below the green line' : r === 'red' ? 'above the red line' : 'between the green and red lines'
  return `${RATING_LABEL[r]}: weighted result ${band}; weakest on ${shortWord(worstD.short)}, strongest on ${shortWord(best.short)}.`
}

/** A country's rating on the Market overview: the indicator that drives it, and how many indicators have data. */
export function countryWhy(cells: { label: string; band: number | null }[], raw: number | null, withData: number, applicable: number): string {
  if (raw == null) return `No rating: ${withData} of ${applicable} indicators have data.`
  const top = cells.filter((c) => c.band != null).reduce<{ label: string; band: number | null } | null>((a, b) => (a == null || b.band! > a.band! ? b : a), null)
  return `${RATING_LABEL[ratingOf(raw)]}${top ? `, driven by ${top.label.toLowerCase()}` : ''}; ${withData} of ${applicable} indicators have data.`
}

type ScoreSnap = { overall: number | null; dims: Record<Dim, number | null> }

/** Why a supplier's scenario rating is what it is: no exposure, a moved dimension, or a band change. */
export function stressWhy(s: Supplier, base: ScoreSnap | undefined, after: ScoreSnap, sc: Scenario): string {
  const dep = CHINA_DEP[s.id] ?? 0
  if (dep === 0) return 'No change: not exposed to the scenario.'
  if (after.overall == null) return overallWhy(after.dims, after.overall)
  const ar = ratingOf(after.overall)
  const br = base?.overall != null ? ratingOf(base.overall) : null
  const moved = DIMS.filter((d) => {
    const a = after.dims[d.id], b = base?.dims[d.id]
    return a != null && b != null && Math.abs(a - b) > 1e-9
  })
  const band = br && br !== ar
    ? `${RATING_LABEL[ar]}: rating band changed from ${RATING_LABEL[br]} to ${RATING_LABEL[ar]}.`
    : `${RATING_LABEL[ar]}: no change of rating band.`
  if (!moved.length) return `${band} No dimension moved under the China export-licence scenario.`
  const names = moved.length === 1 ? dimWord(moved[0].id) : `${moved.slice(0, -1).map((d) => dimWord(d.id)).join(', ')} and ${dimWord(moved[moved.length - 1].id)}`
  const driver = dimDriver(s, moved[0].id, sc).driver
  return `${band} ${names} moved under the China export-licence scenario because of dependence on China${driver ? `, driven by ${driver}` : ''}.`
}

/** Why an indicator rating is what it is under the rules in force. A missing figure is never a 0. */
export function indicatorWhy(score: number | null, metric: string, noSource = false): string {
  if (noSource) return 'No source in the MVP'
  if (!metric) return 'No rating: this indicator has no scored metric.'
  if (score == null) return 'No rating: unknown, no source figure.'
  const r = ratingOf(score)
  if (r === 'green') return 'Green: the value falls in the green band, below the green line.'
  if (r === 'red') return 'Red: the value falls above the red line.'
  return 'Amber: the value falls between the green and red lines.'
}

/** Why a Level 2 or Level 1 roll-up has its band: counts of the indicators beneath it. */
export function rollupWhy(score: number | null, bands: Rating[]): string {
  const n = (x: Rating) => bands.filter((b) => b === x).length
  const unknown = n('unknown') + n('insufficient')
  if (score == null) return `No rating: ${unknown} of ${bands.length} indicators are unknown.`
  return `${RATING_LABEL[ratingOf(score)]}: ${n('red')} red, ${n('amber')} amber, ${n('green')} green, ${unknown} unknown.`
}

/** Why a re-score is material or not, from the rule the screen already applied. No decimal. */
export function rescoreWhy(run: { material: boolean; original: { rating: string }; rescored: { rating: string }; crossed: string[] }): string {
  const from = RATING_LABEL[run.original.rating as Rating] ?? run.original.rating
  const to = RATING_LABEL[run.rescored.rating as Rating] ?? run.rescored.rating
  if (!run.material) return 'Not material: the rating band is the same and the overall score moved by less than the minimum.'
  if (run.original.rating !== run.rescored.rating) return `Material change: rating band changed from ${from} to ${to}.`
  return 'Material change: the overall score moved by at least the minimum.'
}

export const WhyLine = ({ text, id }: { text: string; id?: string }) => <div className="why-line small muted" data-testid={id ? `why-${id}` : undefined}>{text}</div>

/** The "Why?" link and the panel it opens. */
export function WhyButton({ title, id, children }: { title: string; id: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="linkbtn small why-btn" data-testid={`why-btn-${id}`} onClick={() => setOpen(true)} aria-label={`Why: ${title}`}>Why?</button>
      {open && createPortal(<Drawer title={title} onClose={() => setOpen(false)}><div data-testid={`why-panel-${id}`}>{children}</div></Drawer>, document.body)}
    </>
  )
}

const RULES = `Ratings: green below ${CONFIG.greenBelow}, red above ${CONFIG.redAbove} on a scale where 1 is most favourable. The headline is the worst of the three risk dimensions. A headline needs at least ${Math.round(CONFIG.minCoverage * 100)}% of metrics with data.`

/** The full explanation of a supplier's rating: the three dimensions, and every metric under them. */
export function SupplierWhyPanel({ s }: { s: Supplier }) {
  const c07 = useC07Numbers()
  const w = supplierWhy(s)
  const rs = dashboardRatings(s)
  return (
    <>
      <p style={{ marginTop: 0 }}><strong>{w.line}</strong></p>
      <p className="muted small">{RULES}</p>
      <DataTable hidePagerUpTo={10}>
        <thead><tr><th data-info="dimension">Dimension</th><th data-info="rating" data-filter>Rating</th><th data-info="driver">What drives it</th></tr></thead>
        <tbody>
          <tr><td>Price and total cost</td><td>Scored per requirement</td><td className="small">{priceWhy(s)}</td></tr>
          {RISK_DIMS.map((d) => {
          const r = rs[d.id as keyof typeof rs]
          return <tr key={d.id}><td>{d.label}{w.worstDim === d.id && <span className="muted small"> · sets the headline</span>}</td><td>{r === 'unknown' ? 'No rating' : RATING_LABEL[r]}</td><td className="small">{dimWhy(s, d.id)}</td></tr>
        })}</tbody>
      </DataTable>
      <h3 style={{ margin: '14px 0 6px' }}>Metrics behind it</h3>
      <DataTable hidePagerUpTo={10}>
        <thead><tr><th data-info="metric">Metric</th><th data-info="rating" data-filter>Rating</th><th data-info="score">Score</th></tr></thead>
        <tbody>{METRICS.filter((m) => !excludedByBasis(m)).map((m) => {
          const v = metricScore(s, m.id)
          const showNum = !isC07Derived(m.product) || c07
          return <tr key={m.id}><td>{m.label}</td><td>{v == null ? 'No data' : RATING_LABEL[ratingOf(v)]}</td><td>{v == null ? 'Not supplied' : showNum ? v.toFixed(1) : <span className="muted small">Rating only for your role</span>}</td></tr>
        })}</tbody>
      </DataTable>
    </>
  )
}

/** The full explanation of an overall (weighted) rating on the Comparison: weights, each dimension's rating and score, and the data share. */
export function OverallWhyPanel({ dims, overall, weights, coveragePct }: { dims: Record<Dim, number | null>; overall: number | null; weights: Record<Dim, number>; coveragePct: number }) {
  return (
    <>
      <p style={{ marginTop: 0 }}><strong>{overallWhy(dims, overall)}</strong></p>
      <p className="muted small">{RULES} The overall result is the weighted average of the four dimensions, using the weightings on this screen.</p>
      <DataTable hidePagerUpTo={10}>
        <thead><tr><th data-info="dimension">Dimension</th><th data-info="weight">Weight</th><th data-info="rating" data-filter>Rating</th><th data-info="score">Score</th></tr></thead>
        <tbody>{DIMS.map((d) => <tr key={d.id}><td>{d.label}</td><td>{weights[d.id]}%</td><td>{dims[d.id] == null ? 'No rating' : RATING_LABEL[ratingOf(dims[d.id])]}</td><td>{dims[d.id] == null ? 'Not available' : dims[d.id]!.toFixed(1)}</td></tr>)}</tbody>
      </DataTable>
      <p className="muted small" style={{ marginBottom: 0 }}>{coveragePct}% of applicable metrics have data.</p>
    </>
  )
}
