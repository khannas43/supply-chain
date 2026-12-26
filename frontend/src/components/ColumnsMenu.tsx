// The "Columns" button above a table: tick boxes for the columns that may be hidden, "Show all" and "Back to default".
// The panel opens in the page (not floating), so a scrolling table cannot cut it off. The choice is remembered in this browser, per table.
import { useState } from 'react'

export interface ColumnChoice { id: string; label: string; hiddenByDefault: boolean }
const KEY = 'proto.columns.v1'
type Stored = Record<string, Record<string, boolean>>

const read = (): Stored => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown; return v && typeof v === 'object' ? (v as Stored) : {} } catch { return {} } }

/** Which columns of one table are shown: the stored choice over each column's default. */
export function useColumns(table: string | undefined) {
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => (table ? read()[table] ?? {} : {}))
  const save = (next: Record<string, boolean>) => {
    setChosen(next)
    if (!table) return
    try { const all = read(); all[table] = next; localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* storage unavailable */ }
  }
  return { shown: (c: ColumnChoice) => chosen[c.id] ?? !c.hiddenByDefault, set: (id: string, on: boolean) => save({ ...chosen, [id]: on }), showAll: (cs: ColumnChoice[]) => save(Object.fromEntries(cs.map((c) => [c.id, true]))), reset: () => save({}) }
}

export function ColumnsMenu({ columns, shown, onToggle, onShowAll, onReset }: { columns: ColumnChoice[]; shown: (c: ColumnChoice) => boolean; onToggle: (c: ColumnChoice, on: boolean) => void; onShowAll: () => void; onReset: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="columns-bar" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
      <button type="button" className="btn" data-testid="columns-button" aria-expanded={open} onClick={() => setOpen(!open)}>Columns</button>
      {open && (
        <fieldset className="columns-panel" data-testid="columns-panel">
          <legend className="sr-only">Columns shown</legend>
          {columns.map((c) => <label key={c.id} className="row small"><input type="checkbox" checked={shown(c)} onChange={(e) => onToggle(c, e.target.checked)} data-testid={`column-${c.id}`} />{c.label}</label>)}
          <button type="button" className="btn" data-testid="columns-all" onClick={onShowAll}>Show all</button>
          <button type="button" className="btn" data-testid="columns-default" onClick={onReset}>Back to default</button>
        </fieldset>
      )}
    </div>
  )
}
