import { useState, type ReactNode } from 'react'
import { DataTable } from './DataTable'

// Editable configuration rows: text, number and choice cells, with add and remove. Uses DataTable for sort and paging;
// sort order is held steady while cells are edited.
export interface Col<T> {
  key: keyof T & string
  label: string
  info?: string // the column's entry in data/definitions.ts
  type?: 'text' | 'number' | 'select'
  options?: string[]
  step?: number
  readOnly?: boolean
  width?: number
}

export function EditGrid<T extends object>({ label, columns, rows, onChange, editable, makeRow, addLabel, empty }: {
  label: string
  columns: Col<T>[]
  rows: T[]
  onChange: (rows: T[]) => void
  editable: boolean
  makeRow?: () => T
  addLabel?: string
  empty?: ReactNode
}) {
  const [focusRow, setFocusRow] = useState<number | null>(null)
  const set = (i: number, key: string, value: string | number) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)))
  const add = () => {
    if (!makeRow) return
    const next = rows.length
    onChange([...rows, makeRow()])
    setFocusRow(next)
  }
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i))
  return (
    <div className="table-wrap">
      <DataTable className="edit-grid" aria-label={label} editable={editable} focusRowIndex={focusRow} onFocusRowDone={() => setFocusRow(null)}>
        <thead>
          <tr>{columns.map((c) => <th key={c.key} data-info={c.info} data-filter={c.type === 'select' || undefined}>{c.label}</th>)}{editable && makeRow && <th><span className="sr-only">Remove</span></th>}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c) => {
                const v = (r as Record<string, unknown>)[c.key] as string | number
                const name = `${label}: ${c.label}, row ${i + 1}`
                if (!editable || c.readOnly) return <td key={c.key}>{typeof v === 'number' && c.type === 'number' ? v : String(v ?? '')}</td>
                if (c.type === 'select') {
                  return <td key={c.key}><select aria-label={name} value={String(v ?? '')} onChange={(e) => set(i, c.key, e.target.value)}>{(c.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select></td>
                }
                if (c.type === 'number') {
                  return <td key={c.key}><input aria-label={name} type="number" step={c.step ?? 'any'} value={Number.isFinite(v as number) ? (v as number) : ''} style={{ width: c.width ?? 90 }}
                    onChange={(e) => set(i, c.key, e.target.value === '' ? NaN : Number(e.target.value))} /></td>
                }
                return <td key={c.key}><input aria-label={name} value={String(v ?? '')} style={{ width: c.width ?? 160 }} onChange={(e) => set(i, c.key, e.target.value)} /></td>
              })}
              {editable && makeRow && <td><button type="button" className="btn" aria-label={`Remove row ${i + 1} of ${label}`} onClick={() => remove(i)}>Remove</button></td>}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length + 1} className="empty">{empty ?? 'Nothing here yet.'}</td></tr>}
        </tbody>
      </DataTable>
      {editable && makeRow && <button type="button" className="btn" style={{ marginTop: 8 }} onClick={add}>{addLabel ?? 'Add a row'}</button>}
    </div>
  )
}