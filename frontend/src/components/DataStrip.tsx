// One line under a screen's title saying what the data on that screen really is. Each screen fills it from what it shows:
//   Credibl Sandbox: C-05, C-07 · Representative: suppliers, quotes · Simulated: risk event
// Credibl's group reads Sandbox, Production or Sample by mode, like the per-figure labels. "Representative" appears only when something on the screen is
// representative, and names what. A product that is not stored in this browser (C-09 in the demo builds, for one) is not named: the strip never claims data the screen lacks.
import { crediblHas, crediblLabel, crediblWord } from '../data/credibl/store'
import { useExtras } from '../data/credibl/extras'
import { useC09 } from '../data/credibl/c09'
import { SUPPLIER_BY_ID } from '../prototype/data'

export const REPRESENTATIVE_TITLE = 'Invented data shaped like the Credibl and client inputs'

export function DataStrip({ credibl = [], representative = [], simulated = [], children }: { credibl?: string[]; representative?: string[]; simulated?: string[]; children?: React.ReactNode }) {
  useExtras(); useC09() // C-08, C-09, C-11 and C-12 arrive after first paint
  const shown = credibl.filter(crediblHas)
  const byWord = new Map<string, string[]>()
  for (const p of shown) { const w = crediblWord(p); byWord.set(w, [...(byWord.get(w) ?? []), p]) }
  const parts: React.ReactNode[] = []
  for (const [w, ps] of byWord) parts.push(<span key={w} data-strip-group="credibl"><span className={`badge ${w === 'Sample' ? 'b-neutral' : 'b-ok'}`}>{crediblLabel(w, ps.join(', '))}</span></span>)
  if (representative.length) parts.push(<span key="rep" data-strip-group="representative"><span className="badge b-sim" title={REPRESENTATIVE_TITLE}>Representative</span> {representative.join(', ')}</span>)
  if (simulated.length) parts.push(<span key="sim" data-strip-group="simulated"><span className="badge b-sim" title="Not real: made up to show what would happen">Simulated</span> {simulated.join(', ')}</span>)
  return (
    <div className="row data-strip" data-testid="data-strip" data-credibl={shown.join(',')} data-representative={representative.join(',')} data-simulated={simulated.join(',')}>
      {parts.length === 0 && <span className="muted small" data-strip-group="none">No supplier or market data on this screen</span>}
      {parts.map((p, i) => <span key={i} className="small">{i > 0 && <span className="muted"> · </span>}{p}</span>)}
      {children && <span className="muted small">{children}</span>}
    </div>
  )
}

/** What on a screen is representative, given the suppliers it shows: the representative suppliers and their quotes. Credibl's own producers (ids cr-...) are not representative and carry no quote. */
export function repOfSelection(ids: string[]): string[] {
  const reps = ids.filter((id) => !id.startsWith('cr-') && SUPPLIER_BY_ID[id])
  const out: string[] = []
  if (reps.length) out.push('suppliers')
  if (reps.some((id) => SUPPLIER_BY_ID[id]?.quote)) out.push('quotes')
  return out
}

/** A small label for one section of a screen: what that section's data is. Credibl sections read Sandbox, Production or Sample by mode; a representative one names itself. */
export function SectionLabel({ credibl, representative }: { credibl?: string; representative?: string }) {
  useExtras(); useC09()
  if (credibl) return crediblHas(credibl) ? <span className="badge b-ok" data-section-label="credibl" title="Credibl data">{crediblLabel(crediblWord(credibl), credibl)}</span> : null
  return <span className="badge b-sim" data-section-label="representative" title={REPRESENTATIVE_TITLE}>Representative: {representative}</span>
}
