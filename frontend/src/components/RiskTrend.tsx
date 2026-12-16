import { riskHistory } from '../data/credibl/risk'
import { ratingOf } from '../prototype/data'

const W = 132, H = 30
const RATING_COLOUR = { green: 'var(--ok)', amber: 'var(--warn)', red: 'var(--bad)', insufficient: 'var(--muted)', unknown: 'var(--muted)' } as Record<string, string>
const monthName = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Twelve-month history of a country's C-07 score (a sample answer, China and Russia only). A reader who may see numbers gets a line on the 1 to 5 scale;
 * client-facing roles get the same months as green, amber or red squares and the supplier's trend word: no number either way. A month rebuilt from the edition of
 * the time (backfilled) is drawn hollow. Any other country reads "No history sample". */
export function RiskTrend({ code, numbers }: { code: string | null; numbers: boolean }) {
  const h = riskHistory(code)
  if (!h) return <div className="muted small" data-testid="trend-none">No history sample</div>
  const n = h.months.length
  const x = (i: number) => 6 + (i * (W - 12)) / Math.max(1, n - 1)
  const y = (v: number) => H - 5 - ((v - 1) / 4) * (H - 10) // 1 (most favourable) low, 5 high
  const label = numbers
    ? `Score by month, ${monthName(h.months[0].month)} to ${monthName(h.months[n - 1].month)}: ${h.months.map((m) => `${m.month} ${m.raw ?? 'no score'}`).join(', ')}`
    : `Rating by month, ${monthName(h.months[0].month)} to ${monthName(h.months[n - 1].month)}: ${h.months.map((m) => `${m.month} ${m.raw == null ? 'no rating' : ratingOf(m.raw)}`).join(', ')}`
  const pts = h.months.map((m, i) => (m.raw == null ? null : [x(i), y(m.raw)] as const))
  return (
    <div data-testid="trend" style={{ marginTop: 4 }}>
      <svg width={W} height={H} role="img" aria-label={label} style={{ display: 'block' }}>
        {numbers ? (
          <>
            <polyline fill="none" stroke="var(--muted)" strokeWidth="1.5" points={pts.filter(Boolean).map((p) => p!.join(',')).join(' ')} />
            {h.months.map((m, i) => (pts[i] ? <circle key={m.month} cx={pts[i]![0]} cy={pts[i]![1]} r="2.6" fill={m.backfilled ? 'var(--surface)' : 'var(--text, #222)'} stroke="var(--muted)" strokeWidth="1.2" /> : null))}
          </>
        ) : h.months.map((m, i) => {
          const r = m.raw == null ? 'unknown' : ratingOf(m.raw)
          return <rect key={m.month} x={x(i) - 4} y={H / 2 - 5} width="8" height="10" rx="1.5" fill={m.backfilled ? 'var(--surface)' : RATING_COLOUR[r]} stroke={RATING_COLOUR[r]} strokeWidth="1.4" />
        })}
      </svg>
      <div className="muted small" data-testid="trend-text">
        12 months, {monthName(h.months[0].month)} to {monthName(h.months[n - 1].month)} · trend {h.trend ?? 'not given'}
        {h.revisedFrom && <> · <span className="badge b-warn" title="The supplier revised how this score was worked out; the months before are shown as first published">Revised from {monthName(h.revisedFrom.month)} (revision {h.revisedFrom.revision})</span></>}
        {h.months.some((m) => m.backfilled) && <> · hollow: rebuilt from the edition of the time</>}
      </div>
    </div>
  )
}
