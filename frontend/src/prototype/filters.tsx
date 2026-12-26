import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { STAGE_LABELS } from '../data/stage'
import { compare, isSanctionsFlagged, sanctionsFlagOf, type Rating, type Status, type Supplier } from './data'
import { BEST_HIDDEN_LABEL, bestChoice, bestLabel, type BestChoice } from './best'
import { getScreenFilters, setScreenFilters } from './filterStore'
import { useQuotes } from './quotes'
import { useSelection } from './selection'

// Supplier filters shared by the Supplier dashboard, Supplier master and Comparison. A filter only chooses which rows are shown:
// it never changes the ranking, the best-choice marker or what goes into a decision pack.

export type RatingKey = 'green' | 'amber' | 'red' | 'knocked' | 'notscored'
export type SanctionsKey = 'flagged' | 'clear' | 'unscreened' | 'listed' | 'needs_check'
export const ANY = 'any'
export const RATING_OPTIONS: [RatingKey, string][] = [['green', 'Green'], ['amber', 'Amber'], ['red', 'Red'], ['knocked', 'Knocked out'], ['notscored', 'Not scored']]
export const SANCTIONS_OPTIONS: [SanctionsKey, string][] = [['flagged', 'Flagged'], ['listed', 'Listed'], ['needs_check', 'Needs a check'], ['clear', 'Clear'], ['unscreened', 'Not screened']]
const RATING_TITLE = 'Knocked out: cannot supply this requirement. Not scored: missing data (insufficient data or unknown).'
const SANCTIONS_TITLE = 'Flagged: a sanctions match or a possible match (the row chip tells them apart). Not screened: not yet screened, or screening is not available on this data basis. A flag never withholds a supplier.'

export interface SharedFilters { rating: string; sanctions: string; best: boolean }
export interface ListFilters extends SharedFilters { country: string; stage: string }
export const NO_SHARED: SharedFilters = { rating: ANY, sanctions: ANY, best: false }
export const NO_LIST: ListFilters = { ...NO_SHARED, country: ANY, stage: ANY }

export const sanctionsKeyOf = (s: Pick<Supplier, 'sanctions' | 'note' | 'c09Flag'>): SanctionsKey => (s.c09Flag === 'listed' ? 'listed' : s.c09Flag === 'needs_check' ? 'needs_check' : isSanctionsFlagged(s) ? 'flagged' : sanctionsFlagOf(s) === 'clear' ? 'clear' : 'unscreened')

/** The rating a supplier is filtered by: its rating when scored, otherwise why it is not (knocked out, or not scored). */
export function ratingKeyOf(status: Status, rating: Rating): RatingKey {
  if (status === 'excluded') return 'knocked'
  if (status === 'insufficient') return 'notscored'
  return rating === 'green' || rating === 'amber' || rating === 'red' ? rating : 'notscored'
}

/** Filters for one screen, kept for the session (cleared at sign-out). */
export function useScreenFilters<T extends object>(screen: string, initial: T) {
  const [f, setF] = useState<T>(() => getScreenFilters(screen, initial))
  const set = useCallback((patch: Partial<T>) => setF((p) => { const n = { ...p, ...patch }; setScreenFilters(screen, n); return n }), [screen])
  const reset = useCallback(() => { setScreenFilters(screen, initial); setF(initial) }, [screen, initial])
  return [f, set, reset] as const
}

/** The best choice and the ranking it came from, for the whole set a screen ranks, with the screen's weightings, requirement and price basis. */
export function useBest(ids: string[]) {
  const { weights, requirement, priceBasis, dataBasis } = useSelection()
  const { version: qv } = useQuotes()
  return useMemo(() => {
    const res = compare(ids, weights, requirement, undefined, priceBasis)
    const status = new Map<string, Status>([...res.ranked, ...res.excluded, ...res.insufficient].map((a) => [a.supplier.id, a.status]))
    return { best: bestChoice(ids, weights, requirement, priceBasis), status }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join('|'), weights, requirement, priceBasis, dataBasis, qv])
}

function Sel({ label, value, onChange, options, testid, title }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; testid: string; title?: string }) {
  return (
    <div className="field" title={title}>
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid}>
        <option value={ANY}>All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}

/** Rating, sanctions and best choice only: the three filters every screen shares. */
export function BestOnly({ f, set }: { f: SharedFilters; set: (p: Partial<SharedFilters>) => void }) {
  return (
    <div className="field"><label>&nbsp;</label>
      <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={f.best} onChange={(e) => set({ best: e.target.checked })} data-testid="flt-best" />Best choice only</label>
    </div>
  )
}

export function SharedFilterFields({ f, set, noBest = false }: { f: SharedFilters; set: (p: Partial<SharedFilters>) => void; noBest?: boolean }) {
  return (
    <>
      <Sel label="Rating" value={f.rating} onChange={(v) => set({ rating: v })} options={RATING_OPTIONS} testid="flt-rating" title={RATING_TITLE} />
      <Sel label="Sanctions" value={f.sanctions} onChange={(v) => set({ sanctions: v })} options={SANCTIONS_OPTIONS} testid="flt-sanctions" title={SANCTIONS_TITLE} />
      {!noBest && <BestOnly f={f} set={set} />}
    </>
  )
}

/** The full set for a screen that has no other filters of its own: country and stage as well. */
export function ListFilterFields({ f, set, countries }: { f: ListFilters; set: (p: Partial<ListFilters>) => void; countries: string[] }) {
  return (
    <>
      <Sel label="Country" value={f.country} onChange={(v) => set({ country: v })} options={countries.map((c) => [c, c])} testid="flt-country" />
      <Sel label="Stage" value={f.stage} onChange={(v) => set({ stage: v })} options={STAGE_LABELS.map((c) => [c, c])} testid="flt-stage" />
      <SharedFilterFields f={f} set={set} />
    </>
  )
}

export const sharedActive = (f: SharedFilters) => f.rating !== ANY || f.sanctions !== ANY || f.best

/** Does a supplier pass the shared filters? `isBest` comes from the best choice of the whole set, not from the visible rows. */
export function passesShared(f: SharedFilters, x: { rating: RatingKey; sanctions: SanctionsKey; isBest: boolean }) {
  if (f.rating !== ANY && x.rating !== f.rating) return false
  // Listed and Needs a check are kinds of Flagged: the broad filter keeps both
  if (f.sanctions !== ANY && x.sanctions !== f.sanctions && !(f.sanctions === 'flagged' && (x.sanctions === 'listed' || x.sanctions === 'needs_check'))) return false
  if (f.best && !x.isBest) return false
  return true
}

/** "Showing x of y suppliers" and the reset control. Shown whenever a filter is on, so hidden rows are never missed. */
export function Showing({ shown, total, active, onReset, withReset = true }: { shown: number; total: number; active: boolean; onReset: () => void; withReset?: boolean }) {
  return (
    <div className="row small" data-testid="flt-bar" style={{ alignItems: 'center' }}>
      <span data-testid="flt-showing" role="status" aria-live="polite">Showing {shown} of {total} suppliers</span>
      {active && <span className="badge b-warn" data-testid="flt-on">Filters on</span>}
      {withReset && <button className="btn" data-testid="flt-reset" onClick={onReset} disabled={!active}>Reset filters</button>}
    </div>
  )
}

export function BestBadge({ best, id }: { best: Pick<BestChoice, 'joint'>; id: string }) {
  return <span className="badge b-best" data-testid={`best-${id}`} title="The most favourable overall result among suppliers that are scored, can supply the requirement and carry no sanctions flag. A marker, not a withhold: every other supplier stays listed.">★ {bestLabel(best)}</span>
}

/** The banner above a table: who the best choice is, which set it is among, why, and a warning when a filter hides it. */
export function BestBanner({ best, setText, visibleIds, onReset, children }: { best: BestChoice; setText: string; visibleIds: string[]; onReset: () => void; children?: ReactNode }) {
  const hidden = best.ids.filter((id) => !visibleIds.includes(id))
  const all = hidden.length > 0 && hidden.length === best.ids.length
  return (
    <div className="best-banner" data-testid="best-banner" role="status">
      <div><strong data-testid="best-head">{best.ids.length ? `${bestLabel(best)}: ${best.winners.map((a) => a.supplier.name).join(', ')}` : 'No best choice'}</strong> <span className="muted small" data-testid="best-set">{setText}</span></div>
      <div className="small" data-testid="best-why">{best.line}</div>
      {hidden.length > 0 && (
        <div className="small bad-text" data-testid="best-hidden" role="alert">
          {all ? BEST_HIDDEN_LABEL : `${hidden.length} of ${best.ids.length} joint best choices hidden by the current filter`}.{' '}
          <button className="linkbtn" onClick={onReset} data-testid="best-hidden-reset">Reset filters</button>
        </div>
      )}
      {children}
    </div>
  )
}
