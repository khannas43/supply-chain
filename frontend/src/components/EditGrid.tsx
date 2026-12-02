import type { ReactNode } from 'react'

// A small editable grid for configuration rows: text, number and choice cells, with add and remove. It is a form, not a data table,
// so it does not page or sort (rows would jump while being typed into).
export interface Col<T> {
  key: keyof T & string
  label: string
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
  const set = (i: number, key: string, value: string | number) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)))
  return (
    <div className="table-wrap">
      <table className="edit-grid" aria-label={label}>
        <thead>
          <tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{editable && makeRow && <th><span className="sr-only">Remove</span></th>}</tr>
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
              {editable && makeRow && <td><button type="button" className="btn" aria-label={`Remove row ${i + 1} of ${label}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>Remove</button></td>}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length + 1} className="empty">{empty ?? 'Nothing here yet.'}</td></tr>}
        </tbody>
      </table>
      {editable && makeRow && <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => onChange([...rows, makeRow()])}>{addLabel ?? 'Add a row'}</button>}
    </div>
  )
}
