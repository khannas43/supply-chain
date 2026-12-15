import { freshnessOf, freshnessRuleFor, type FreshnessRule } from '../data/freshness'

const fmt = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

// The as-of date, how often the source publishes and how far behind it usually is. Shows Stale only when the figure is older than its own rule allows.
export function FreshnessNote({ product, asOf, compact = false, rule: own }: { product: string; asOf: string; compact?: boolean; rule?: FreshnessRule }) {
  const rule = own ?? freshnessRuleFor(product)
  if (!rule) return <span className="muted small">As of {fmt(asOf)}</span>
  const f = freshnessOf(rule, asOf)
  return (
    <span className="muted small" title={`${f.rule}. Stale after ${f.limitMonths} months.`}>
      As of {fmt(asOf)} · {f.cadence}{compact ? '' : `, ${f.delay}`}
      {f.stale && <> <span className="badge b-warn">Stale</span></>}
    </span>
  )
}
