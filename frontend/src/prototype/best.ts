import {
  DIMS, compare, isSanctionsFlagged, ratingOf, sanctionsFlagOf, type Assessment, type Dim, type PriceBasis, type Requirement,
} from './data'

// The best choice: the top-ranked supplier on the existing four-dimension score, among suppliers that are scored, can supply the requirement
// (no knock-out) and carry no sanctions flag. A flagged, knocked-out or not-scored supplier stays listed with its label and never carries the marker.
// It is worked out on every ranked supplier of the set a screen ranks, never on the rows a filter leaves visible, and it never changes the ranking.

export const BEST_LABEL = 'Best choice'
export const JOINT_BEST_LABEL = 'Joint best choice'
export const BEST_HIDDEN_LABEL = 'Best choice hidden by the current filter'

/** Equal overall results are joint only when they agree to two decimals, the precision the decision pack prints. */
export const sameScore = (a: number, b: number) => a.toFixed(2) === b.toFixed(2)

export interface BestChoice {
  /** Every supplier that carries the marker (more than one only when they are joint). */
  ids: string[]
  joint: boolean
  winners: Assessment[]
  /** The best-ranked eligible supplier that is not a winner. */
  runnerUp: Assessment | null
  /** Suppliers ranked above the winner that carry a sanctions flag, so cannot carry the marker. */
  flaggedAbove: Assessment[]
  /** How many suppliers were ranked (scored) in the set. */
  rankedCount: number
  setSize: number
  line: string
}

const dimWord = (d: Dim) => (DIMS.find((x) => x.id === d)?.short ?? d).toLowerCase()
const names = (as: Assessment[]) => as.map((a) => a.supplier.name).join(' and ')

/** The reason line, in words. Counts of suppliers are allowed; no score value is ever written into it. */
export function bestWhy(winners: Assessment[], runnerUp: Assessment | null, flaggedAbove: Assessment[], rankedCount: number): string {
  if (rankedCount === 0) return 'No supplier is ranked yet, so there is no best choice.'
  if (!winners.length) return 'Every ranked supplier carries a sanctions flag, so none is marked as the best choice. The flag is shown on each; none is withheld.'
  const top = winners[0]
  const parts: string[] = []
  if (winners.length > 1) {
    parts.push(`${names(winners)} are level on the overall result of the ${rankedCount} ranked suppliers.`)
  } else {
    const greens = DIMS.filter((d) => ratingOf(top.dims[d.id]) === 'green').length
    const strongest = DIMS.reduce((a, b) => ((top.dims[b.id] ?? 9) < (top.dims[a.id] ?? 9) ? b : a))
    parts.push(`${top.supplier.name} has the most favourable overall result of the ${rankedCount} ranked suppliers, ${greens === DIMS.length ? 'green on all four dimensions' : `strongest on ${dimWord(strongest.id)}`}.`)
  }
  if (flaggedAbove.length) parts.push(`${names(flaggedAbove)} rank${flaggedAbove.length > 1 ? '' : 's'} higher but ${flaggedAbove.length > 1 ? 'carry' : 'carries'} a sanctions flag, so ${flaggedAbove.length > 1 ? 'are' : 'is'} not marked. The flag does not withhold a supplier.`)
  if (runnerUp) {
    const weaker = DIMS.filter((d) => runnerUp.dims[d.id] != null && top.dims[d.id] != null).reduce<{ d: Dim; gap: number } | null>((a, d) => {
      const gap = runnerUp.dims[d.id]! - top.dims[d.id]!
      return a == null || gap > a.gap ? { d: d.id, gap } : a
    }, null)
    const cheaper = runnerUp.landed.total < top.landed.total
    parts.push(`${runnerUp.supplier.name} is next and is not the best choice: ${weaker && weaker.gap > 0 ? `weaker on ${dimWord(weaker.d)}` : 'a weaker overall result'}${cheaper ? ', although its landed cost is lower' : ''}.`)
  }
  const f = sanctionsFlagOf(top.supplier)
  if (f === 'not_screened') parts.push('Not yet screened for sanctions.')
  if (f === 'unavailable') parts.push('Sanctions not screened on this basis.')
  return parts.join(' ')
}

/** The best choice among `ids`: pass every supplier the screen ranks, never the rows a filter shows. */
export function bestChoice(ids: string[], weights: Record<Dim, number>, req: Requirement, priceBasis: PriceBasis = 'client'): BestChoice {
  const { ranked } = compare(ids, weights, req, undefined, priceBasis)
  const eligible = ranked.filter((a) => !isSanctionsFlagged(a.supplier))
  const top = eligible[0]
  const winners = top ? eligible.filter((a) => sameScore(a.overall!, top.overall!)) : []
  const runnerUp = eligible.find((a) => !winners.includes(a)) ?? null
  const flaggedAbove = top ? ranked.filter((a) => isSanctionsFlagged(a.supplier) && (a.overall! < top.overall! && !sameScore(a.overall!, top.overall!))) : []
  return { ids: winners.map((a) => a.supplier.id), joint: winners.length > 1, winners, runnerUp, flaggedAbove, rankedCount: ranked.length, setSize: ids.length, line: bestWhy(winners, runnerUp, flaggedAbove, ranked.length) }
}

export const bestLabel = (b: Pick<BestChoice, 'joint'>) => (b.joint ? JOINT_BEST_LABEL : BEST_LABEL)
