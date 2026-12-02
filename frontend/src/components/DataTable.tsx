import {
  Children, Fragment, cloneElement, isValidElement, useLayoutEffect, useMemo, useRef, useState,
  type ComponentProps, type ReactElement, type ReactNode,
} from 'react'

// A drop-in for <table>: every header sorts (click to cycle ascending, descending, off) and rows are paged 10, 20, 50 or 100 at a time.
// It works from the table's own <thead> and <tbody>, so screens keep writing ordinary rows. Sort keys are read from the rendered cells,
// which means badges and links sort by what the user sees. Every row stays in the page (rows on other pages are hidden), so
// anything in a row keeps its state while paging.
export const PAGE_SIZES = [10, 20, 50, 100] as const
const SIZE_KEY = 'proto.pageSize'

const loadSize = (): number => {
  try { const n = Number(localStorage.getItem(SIZE_KEY)); if ((PAGE_SIZES as readonly number[]).includes(n)) return n } catch { /* storage unavailable */ }
  return PAGE_SIZES[0]
}

// children of an element as a flat list, looking through fragments and skipping false, null and empty values
function flat(node: ReactNode): ReactElement[] {
  const out: ReactElement[] = []
  Children.forEach(node, (c) => {
    if (!isValidElement(c)) return
    if (c.type === Fragment) out.push(...flat((c.props as { children?: ReactNode }).children))
    else out.push(c)
  })
  return out
}

const textOfNode = (n: ReactNode): string => {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(textOfNode).join('')
  if (isValidElement(n)) return textOfNode((n.props as { children?: ReactNode }).children)
  return ''
}

const NUM = /^\s*(?:USD\s*)?[$€£]?\s*(-?\d[\d,]*(?:\.\d+)?)/
const MONTHS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i

// compare what the user sees: numbers by value, dates by time, everything else as text; empty values always last
export function compareText(a: string, b: string): number {
  const x = a.trim(), y = b.trim()
  if (!x && !y) return 0
  if (!x) return 1
  if (!y) return -1
  const nx = NUM.exec(x), ny = NUM.exec(y)
  const dateish = (s: string) => /^\d{4}-\d{2}-\d{2}/.test(s) || (MONTHS.test(s) && /\d{4}/.test(s))
  if (dateish(x) && dateish(y)) {
    const dx = Date.parse(x.replace(' at ', ' ')), dy = Date.parse(y.replace(' at ', ' '))
    if (!Number.isNaN(dx) && !Number.isNaN(dy)) return dx - dy
  }
  if (nx && ny) return Number(nx[1].replace(/,/g, '')) - Number(ny[1].replace(/,/g, ''))
  return x.localeCompare(y, 'en', { numeric: true, sensitivity: 'base' })
}

type Sort = { col: number; dir: 1 | -1 } | null

export function DataTable({ children, ...rest }: ComponentProps<'table'>) {
  const kids = flat(children)
  const thead = kids.find((k) => k.type === 'thead')
  const tbody = kids.find((k) => k.type === 'tbody')
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  const [sort, setSort] = useState<Sort>(null)
  const [size, setSizeState] = useState(loadSize)
  const [page, setPage] = useState(0)
  const [keys, setKeys] = useState<Map<string, string[]>>(new Map())

  // the rows, each with a stable id
  const rows = useMemo(() => (tbody ? flat((tbody.props as { children?: ReactNode }).children).filter((r) => r.type === 'tr') : []), [tbody])
  // a row that only carries an "empty" message is not data: it is always shown and not counted
  const isMessage = (r: ReactElement) => flat((r.props as { children?: ReactNode }).children).some((c) => String((c.props as { className?: string }).className ?? '').split(' ').includes('empty'))
  const rowId = (r: ReactElement, i: number) => (r.key != null ? String(r.key) : `#${i}`)

  // read the rendered text of every cell, so sorting follows what is on screen
  useLayoutEffect(() => {
    const body = tbodyRef.current
    if (!body || !sort) return
    const next = new Map<string, string[]>()
    for (const tr of Array.from(body.rows)) {
      const id = tr.dataset.rid
      if (id == null) continue
      const cells: string[] = []
      for (const td of Array.from(tr.cells)) {
        cells.push(td.textContent ?? '')
        for (let s = 1; s < td.colSpan; s++) cells.push('')
      }
      next.set(id, cells)
    }
    setKeys(next)
  }, [tbody, sort])

  if (!thead || !tbody) return <table {...rest}>{children}</table>

  const ids = rows.map(rowId)
  const messageRows = new Set(rows.map((r, i) => (isMessage(r) ? i : -1)).filter((i) => i >= 0))
  const order = ids.map((_, i) => i).filter((i) => !messageRows.has(i))
  if (sort) {
    order.sort((a, b) => {
      const c = compareText(keys.get(ids[a])?.[sort.col] ?? '', keys.get(ids[b])?.[sort.col] ?? '') * sort.dir
      return c || a - b
    })
  }
  const total = order.length
  const pages = Math.max(1, Math.ceil(total / size))
  const cur = Math.min(page, pages - 1)
  const from = cur * size
  const visible = new Set(order.slice(from, from + size))

  const setSize = (n: number) => {
    setSizeState(n); setPage(0)
    try { localStorage.setItem(SIZE_KEY, String(n)) } catch { /* ignore */ }
  }
  const cycle = (col: number) => {
    setPage(0)
    setSort((s) => (!s || s.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null))
  }

  // header cells: a button that sorts. Cells with no text (a checkbox column) or a column span stay plain.
  const headRows = flat((thead.props as { children?: ReactNode }).children).filter((r) => r.type === 'tr')
  let col = 0
  const newHead = headRows.map((hr, hi) => {
    if (hi !== headRows.length - 1) return hr // only the last header row names columns
    const cells = flat((hr.props as { children?: ReactNode }).children).map((th) => {
      const i = col++
      const label = (th.props as { children?: ReactNode }).children
      const span = (th.props as { colSpan?: number }).colSpan ?? 1
      col += span - 1
      const srOnly = flat(label).some((c) => String((c.props as { className?: string }).className ?? '').includes('sr-only'))
      if (th.type !== 'th' || span > 1 || srOnly || textOfNode(label).trim() === '') return th
      const active = sort?.col === i
      return cloneElement(th, {
        'aria-sort': active ? (sort!.dir === 1 ? 'ascending' : 'descending') : 'none',
      } as object, <button type="button" className="thbtn" onClick={() => cycle(i)}>{label}<span className="sortmark" aria-hidden="true">{active ? (sort!.dir === 1 ? ' ▲' : ' ▼') : ' ↕'}</span></button>)
    })
    return cloneElement(hr, undefined, ...cells)
  })

  const newRows = [...order, ...messageRows].map((i) => cloneElement(rows[i], { 'data-rid': ids[i], hidden: !messageRows.has(i) && !visible.has(i) } as object))
  const shown = total === 0 ? '0' : `${from + 1} to ${Math.min(total, from + size)}`
  const others = kids.filter((k) => k !== thead && k !== tbody)

  return (
    <>
      <table {...rest}>
        {cloneElement(thead, undefined, ...newHead)}
        {cloneElement(tbody, { ref: tbodyRef } as object, ...newRows)}
        {others}
      </table>
      <div className="pager" role="group" aria-label="Table paging">
        <label>Rows per page{' '}
          <select value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Rows per page">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="muted small" role="status">{shown} of {total}</span>
        <button type="button" className="btn" onClick={() => setPage(cur - 1)} disabled={cur === 0} aria-label="Previous page">‹ Previous</button>
        <span className="small">Page {cur + 1} of {pages}</span>
        <button type="button" className="btn" onClick={() => setPage(cur + 1)} disabled={cur >= pages - 1} aria-label="Next page">Next ›</button>
      </div>
    </>
  )
}
