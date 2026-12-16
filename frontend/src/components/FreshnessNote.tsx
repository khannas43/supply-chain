import type { FreshnessRule } from '../data/freshness'
import { freshnessText } from './SourceLine'

// The as-of date, how often the source publishes and how far behind it usually is. Shows Stale only when the figure is older than its own rule allows.
export function FreshnessNote({ product, asOf, compact = false, rule: own }: { product: string; asOf: string; compact?: boolean; rule?: FreshnessRule }) {
  const f = freshnessText(product, asOf, own, compact)
  return (
    <span className="muted small" title={f.rule ? `${f.rule}. Stale after ${f.limitMonths} months.` : undefined}>
      {f.text}
      {f.stale && <> <span className="badge b-warn">Stale</span></>}
    </span>
  )
}
