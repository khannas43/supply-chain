import type { ReactNode } from 'react'
import { freshnessOf, freshnessRuleFor, type FreshnessRule } from '../data/freshness'
import { joinParts, tidy } from '../data/text'

// A source line is built in one place, so every screen punctuates it the same way: parts are cleaned of any trailing stop, comma or colon,
// joined with ". ", and the line ends with a single full stop (see data/text.ts). Do not concatenate sentences by hand.
export { joinParts, tidy }

export const fmtDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** "As of 27 Oct 2026 · Annual, no usual delay", with no end punctuation. Without a rule it is only the date. */
export function freshnessText(product: string, asOf: string, own?: FreshnessRule, compact = false) {
  const rule = own ?? freshnessRuleFor(product)
  if (!rule) return { text: `As of ${fmtDay(asOf)}`, stale: false, rule: null as string | null, limitMonths: 0 }
  const f = freshnessOf(rule, asOf)
  return { text: `As of ${fmtDay(asOf)} · ${f.cadence}${compact ? '' : `, ${f.delay}`}`, stale: f.stale, rule: f.rule, limitMonths: f.limitMonths }
}

/** The dates part of a source line: "As of 27 Oct 2026 · Annual, no usual delay. Refreshed 25 Nov 2026." */
export function datesText({ product, asOf, refreshed, rule }: { product: string; asOf: string; refreshed?: string | null; rule?: FreshnessRule }) {
  return joinParts([freshnessText(product, asOf, rule).text, refreshed ? `Refreshed ${fmtDay(refreshed)}` : null])
}

// A full source line: the source, when it describes and was refreshed, and the licence or credit. `children` (feed-loss badges and the like) follow it.
export function SourceLine({ source, product, asOf, refreshed, licence, rule, children }: {
  source: string; product: string; asOf: string; refreshed?: string | null; licence?: string; rule?: FreshnessRule; children?: ReactNode
}) {
  const f = freshnessText(product, asOf, rule)
  return (
    <p className="muted small" style={{ marginBottom: 0 }}>
      {joinParts([`Source: ${tidy(source)}`, datesText({ product, asOf, refreshed, rule }), licence])}
      {f.stale && <> <span className="badge b-warn" title={`Older than its own rule allows: ${f.rule}. Stale after ${f.limitMonths} months.`}>Stale</span></>}
      {children}
    </p>
  )
}
