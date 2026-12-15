// How fresh a source has to be depends on how often it publishes, so there is one rule per source and not one number of hours for all.
//   annual   : published once a year (national production statistics, registries, tariff schedules, hazard layers)
//   monthly  : published every month with a short lag (scores, price proxies)
//   lagged   : published every month but the latest month is several months behind (trade statistics)
// The rule is   age of the figure <= period + usual delay + grace   (all in months). Past that, the figure is stale.

export type Cadence = 'annual' | 'monthly' | 'lagged'

export interface FreshnessRule {
  cadence: Cadence
  /** Months between releases. */
  periodMonths: number
  /** How many months behind the newest figure normally is when it is published. */
  usualDelayMonths: number
  /** Slack before it counts as late. */
  graceMonths: number
}

// By data product code. Values are working assumptions until the supplier confirms its refresh periods (the draft pack says "to be confirmed").
export const FRESHNESS_RULES: Record<string, FreshnessRule> = {
  'C-01': { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 },
  'C-02': { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 },
  'C-03': { cadence: 'lagged', periodMonths: 1, usualDelayMonths: 3, graceMonths: 1 },
  'C-04': { cadence: 'monthly', periodMonths: 1, usualDelayMonths: 2, graceMonths: 1 },
  'C-05': { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 },
  'C-07': { cadence: 'monthly', periodMonths: 1, usualDelayMonths: 1, graceMonths: 1 },
  'C-08': { cadence: 'monthly', periodMonths: 1, usualDelayMonths: 0, graceMonths: 1 },
  'C-09': { cadence: 'monthly', periodMonths: 1, usualDelayMonths: 0, graceMonths: 1 },
  'C-10': { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 },
  'C-11': { cadence: 'monthly', periodMonths: 1, usualDelayMonths: 0, graceMonths: 1 },
  'C-12': { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 },
}

// An annual baseline inside a product that is otherwise monthly (conflict events are published once a year).
export const ANNUAL_BASELINE: FreshnessRule = { cadence: 'annual', periodMonths: 12, usualDelayMonths: 0, graceMonths: 1 }

// The prototype's figures are stand-ins dated up to the end of November 2026, so "today" is fixed to keep every screen and check the same.
// Replace with the real date when live data arrives.
export const PROTOTYPE_TODAY = '2026-11-26'

/** The rule for a product, or for the first code in a label such as "C-02 / C-07". Null for sources with no rule (a client quote file). */
export function freshnessRuleFor(product: string): FreshnessRule | null {
  const code = product.match(/C-\d\d/)?.[0]
  return (code && FRESHNESS_RULES[code]) || null
}

const months = (from: string, to: string) => {
  const a = new Date(`${from.slice(0, 10)}T00:00:00Z`), b = new Date(`${to.slice(0, 10)}T00:00:00Z`)
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + (b.getUTCDate() - a.getUTCDate()) / 31
}

const CADENCE_LABEL: Record<Cadence, string> = { annual: 'Annual', monthly: 'Monthly', lagged: 'Monthly (lagged)' }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export interface Freshness {
  stale: boolean
  /** "Annual", "Monthly" or "Monthly, lagged". */
  cadence: string
  /** The rule in words: how often it is published and how far behind the newest figure usually is. */
  rule: string
  /** What to expect, for a tile: "usually 3 months behind", or "no usual delay". */
  delay: string
  /** The longest the figure may be before it counts as stale, in months. */
  limitMonths: number
  ageMonths: number
}

export function freshnessOf(rule: FreshnessRule, asOf: string, today: string = PROTOTYPE_TODAY): Freshness {
  const limitMonths = rule.periodMonths + rule.usualDelayMonths + rule.graceMonths
  const ageMonths = months(asOf, today)
  const every = rule.periodMonths === 12 ? 'once a year' : rule.periodMonths === 1 ? 'every month' : `every ${plural(rule.periodMonths, 'month')}`
  const delay = rule.usualDelayMonths ? `usually ${plural(rule.usualDelayMonths, 'month')} behind` : 'no usual delay'
  return { stale: ageMonths > limitMonths, cadence: CADENCE_LABEL[rule.cadence], rule: `Published ${every}; ${delay}`, delay, limitMonths, ageMonths }
}

/** Delivery, not data age: has the source delivered when it should have? Used on the source health screen, where only the last delivery is known. */
export function deliveryOverdue(rule: FreshnessRule, lastUsable: string | null, today: string = PROTOTYPE_TODAY): boolean {
  if (!lastUsable) return true
  return months(lastUsable, today) > rule.periodMonths + rule.graceMonths
}
