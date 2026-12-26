import { registryMatch } from '../data/credibl/registry'
import { useC09 } from '../data/credibl/c09'
import { confidenceLine, producerScore } from '../data/credibl/risk'
import { ratingOf } from '../prototype/data'
import { RagBadge } from '../prototype/parts'
import { useC07Numbers } from '../prototype/c07'
import type { Supplier } from '../prototype/data'

/** C-07 producer score, only after a genuine C-05 match. Unmatched suppliers keep today's rating and show nothing extra. */
export function ProducerScoreNote({ s, detail = false }: { s: Supplier; detail?: boolean }) {
  useC09() // C-09 loads after first paint; this screen follows it
  const match = registryMatch(s)
  if (!match) return null
  const score = producerScore(match.site_id)
  const numbers = useC07Numbers()
  if (!score) return <div className="muted small" data-testid={`producer-score-${s.id}`}>No C-07 producer sample</div>
  const rating = score.raw == null ? 'insufficient' as const : ratingOf(score.raw)
  return (
    <div className="small" data-testid={`producer-score-${s.id}`}>
      <span className="muted">C-07 producer </span>
      <RagBadge rating={rating} score={numbers ? score.raw : undefined} band={numbers ? undefined : score.band} />
      {confidenceLine(score) && <div className="muted small" data-testid={`producer-conf-${s.id}`}>{confidenceLine(score)}</div>}
      {detail && (
        <>
          {score.reasons.length > 0 && <div className="muted">{score.reasons.join(' · ')}</div>}
          <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {score.ingredients.map((i) => (
              <li key={i.indicator}>{i.name}: {i.band == null ? `Not reported (${(i.missingReason ?? 'not available').replace(/_/g, ' ')})` : numbers ? i.band.toFixed(1) : ratingOf(i.band)}</li>
            ))}
          </ul>
          <div className="muted">Trend {score.trend ?? 'not given'} · methodology {score.methodologyVersion}</div>
        </>
      )}
    </div>
  )
}
