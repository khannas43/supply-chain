import {
  Children, Fragment, cloneElement, isValidElement, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ComponentProps, type ReactElement, type ReactNode,
} from 'react'
import { ColumnsMenu, useColumns, type ColumnChoice } from './ColumnsMenu'
import { InfoTip } from './InfoTip'
import { NO_FILTER, filterOn, filtersVersion, setTableFilter, subscribeFilters, tableFilter } from '../prototype/tablefilters'

// A drop-in for <table>: every header sorts (click to cycle ascending, descending, off) and rows are paged 10, 20, 50 or 100 at a time.
// It works from the table's own <thead> and <tbody>, so screens keep writing ordinary rows. Sort keys are read from the rendered cells,
// which means badges and links sort by what the user sees. Every row stays in the page (rows on other pages are hidden), so
// anything in a row keeps its state while paging.
// A table of more than 5 rows has a search box, and a pick list for each header marked data-filter. A filter only hides rows: nothing is computed from it.
// A table of 8 or more columns has the "Columns" button. With editable set, sort order is fixed after a header click until the sort changes or a row is added or removed (rows do not jump while typing).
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

/** Sort key for a rendered cell: data-sort, then select label / input value, then text. */
export function cellSortText(td: HTMLTableCellElement): string {
  const override = td.getAttribute('data-sort')
  if (override != null) return override
  const input = td.querySelector('input')
  if (input) return input.value
  const select = td.querySelector('select')
  if (select instanceof HTMLSelectElement) {
    const opt = select.selectedOptions[0] ?? select.options[select.selectedIndex]
    return opt?.text ?? ''
  }
  return td.textContent ?? ''
}

type Sort = { col: number; dir: 1 | -1 } | null

const FILTER_FROM = 6 // rows
const COLUMNS_FROM = 8 // columns
/** A header's own words (not the small print beside them): the name of the column. */
const headName = (th: ReactElement): string => {
  const p = th.props as { 'data-col-label'?: string; children?: ReactNode }
  return (p['data-col-label'] ?? (Array.isArray(p.children) ? p.children.filter((c) => typeof c === 'string' || typeof c === 'number').join('') : textOfNode(p.children))).trim()
}

/** What a pick list offers for a cell: its first line, without the small print under it. */
export function cellLead(td: HTMLTableCellElement): string {
  const own = td.getAttribute('data-filter-value')
  if (own != null) return own
  if (td.querySelector('input, select')) return cellSortText(td).trim()
  let out = ''
  const walk = (node: Node): boolean => {
    for (const c of Array.from(node.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) { out += c.textContent ?? ''; continue }
      if (!(c instanceof HTMLElement) || c.tagName === 'BUTTON') continue
      if (out.trim() && (['DIV', 'BR', 'P', 'UL'].includes(c.tagName) || c.classList.contains('muted') || c.classList.contains('small'))) return true
      if (walk(c)) return true
    }
    return false
  }
  walk(td)
  return out.replace(/\s+/g, ' ').trim()
}

type Props = ComponentProps<'table'> & {
  editable?: boolean
  /** Data-row index to show and focus (first input or select) after add-row. */
  focusRowIndex?: number | null
  onFocusRowDone?: () => void
  /** Leave out the page-size choice and the paging when there are this many rows or fewer. By default the smallest page size: all rows are in view anyway. */
  hidePagerUpTo?: number
  /** Fix this table to one of the shared page sizes rather than using the saved preference. */
  fixedPageSize?: (typeof PAGE_SIZES)[number]
  /** Show paging controls above or below the table. */
  pagerPosition?: 'top' | 'bottom'
  /** Render a screen-specific action at the end of the filter bar. */
  filterAction?: ReactNode
  /** Adds the "Columns" button. A header with data-col (and data-col-label) may be hidden; data-col-off hides it at first. The name under which the choice is kept. */
  columnsKey?: string
  /** For a screen that already filters this table itself: no second search bar. */
  noFilterBar?: boolean
}

export function DataTable({ children, editable, focusRowIndex, onFocusRowDone, hidePagerUpTo = PAGE_SIZES[0], fixedPageSize, pagerPosition = 'bottom', columnsKey, noFilterBar, filterAction, ...rest }: Props) {
  const kids = flat(children)
  const thead = kids.find((k) => k.type === 'thead')
  const tbody = kids.find((k) => k.type === 'tbody')
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  const [sort, setSort] = useState<Sort>(null)
  const [savedSize, setSavedSizeState] = useState(loadSize)
  const size = fixedPageSize ?? savedSize
  const [page, setPage] = useState(0)
  const [keys, setKeys] = useState<Map<string, string[]>>(new Map())
  const [frozenOrder, setFrozenOrder] = useState<number[] | null>(null)
  // the header cells of the last header row, with their position (a spanning header counts its span)
  const headCells: { th: ReactElement; at: number; name: string }[] = []
  if (thead) {
    const last = flat((thead.props as { children?: ReactNode }).children).filter((r) => r.type === 'tr').at(-1)
    let at = 0
    for (const th of flat((last?.props as { children?: ReactNode } | undefined)?.children)) {
      const srOnly = flat((th.props as { children?: ReactNode }).children).some((c) => String((c.props as { className?: string }).className ?? '').includes('sr-only'))
      headCells.push({ th, at, name: srOnly ? '' : headName(th) })
      at += (th.props as { colSpan?: number }).colSpan ?? 1
    }
  }
  const tableName = columnsKey ?? headCells.map((h) => h.name).join(',')
  const autoColumns = !columnsKey && headCells.length >= COLUMNS_FROM
  const columns = useColumns(columnsKey ?? (autoColumns ? `auto:${window.location.pathname}|${tableName}` : undefined))

  useSyncExternalStore(subscribeFilters, filtersVersion)
  const filterKey = `${window.location.pathname}|${tableName}`
  const [cells, setCells] = useState<Map<string, { lead: string[]; all: string }>>(new Map())
  const cellsSeen = useRef('')
  // an edited row must not vanish while it is being typed in: an editable table keeps the rows that matched when the filter was last set
  const [kept, setKept] = useState<Set<string> | null>(null)

  // the rows, each with a stable id. A row may be a component: it must pass the props it is given (data-rid, hidden) on to its <tr>
  const rows = useMemo(() => (tbody ? flat((tbody.props as { children?: ReactNode }).children) : []), [tbody])
  // a row that only carries an "empty" message is not data: it is always shown and not counted
  const isMessage = (r: ReactElement) => flat((r.props as { children?: ReactNode }).children).some((c) => String((c.props as { className?: string }).className ?? '').split(' ').includes('empty'))
  const rowId = (r: ReactElement, i: number) => (r.key != null ? String(r.key) : `#${i}`)

  const ids = rows.map(rowId)
  const idsKey = ids.join('\0')
  const messageRows = new Set(rows.map((r, i) => (isMessage(r) ? i : -1)).filter((i) => i >= 0))

  // a row marked data-pinned="last" is not sorted: it stays after every sorted row, in the order it was written (e.g. suppliers with no rank)
  const pinnedLast = (r: ReactElement) => (r.props as Record<string, unknown>)['data-pinned'] === 'last'
  const sortIndices = (keyMap: Map<string, string[]>, s: Sort): number[] => {
    const base = ids.map((_, i) => i).filter((i) => !messageRows.has(i))
    if (!s) return base
    const pinned = base.filter((i) => pinnedLast(rows[i]))
    const sorted = base.filter((i) => !pinnedLast(rows[i]))
    sorted.sort((a, b) => {
      const c = compareText(keyMap.get(ids[a])?.[s.col] ?? '', keyMap.get(ids[b])?.[s.col] ?? '') * s.dir
      return c || a - b
    })
    return [...sorted, ...pinned]
  }

  const readKeysFromDom = (): Map<string, string[]> => {
    const body = tbodyRef.current
    const next = new Map<string, string[]>()
    if (!body) return next
    for (const tr of Array.from(body.rows)) {
      const id = tr.dataset.rid
      if (id == null) continue
      const cells: string[] = []
      for (const td of Array.from(tr.cells)) {
        cells.push(cellSortText(td))
        for (let s = 1; s < td.colSpan; s++) cells.push('')
      }
      next.set(id, cells)
    }
    return next
  }

  // read rendered cell values for sorting
  useLayoutEffect(() => {
    if (!sort) {
      setKeys(new Map())
      if (editable) setFrozenOrder(null)
      return
    }
    const body = tbodyRef.current
    if (!body) return
    const next = readKeysFromDom()
    setKeys(next)
    if (editable) setFrozenOrder(sortIndices(next, sort))
  }, [editable ? idsKey : tbody, sort, editable, idsKey])

  // live re-sort while cells change (read-only tables only)
  useLayoutEffect(() => {
    if (editable || !sort) return
    const body = tbodyRef.current
    if (!body) return
    const next = readKeysFromDom()
    setKeys(next)
  }, [tbody, sort, editable])

  const liveOrder = sort ? sortIndices(keys, sort) : ids.map((_, i) => i).filter((i) => !messageRows.has(i))
  const rawOrder = editable && sort && frozenOrder ? frozenOrder : liveOrder
  const all = rawOrder.filter((i) => i >= 0 && i < rows.length)
  const filterable = !noFilterBar && !!thead && all.length >= FILTER_FROM
  const filter = filterable ? tableFilter(filterKey) : NO_FILTER
  const on = filterOn(filter)
  const matches = (id: string): boolean => {
    const row = cells.get(id)
    if (!row) return true
    const words = filter.q.trim().toLowerCase()
    if (words && !row.all.includes(words)) return false
    return headCells.every((h) => { const want = filter.picks[h.name]; return !want || row.lead[h.at] === want })
  }
  const order = !on ? all : all.filter((i) => (editable && kept ? kept.has(ids[i]) : matches(ids[i])))
  const total = order.length

  // read what each row shows, for the search and the pick lists
  useLayoutEffect(() => {
    const body = tbodyRef.current
    if (!filterable || !body) return
    const next = new Map<string, { lead: string[]; all: string }>()
    for (const tr of Array.from(body.rows)) {
      const id = tr.dataset.rid
      if (id == null) continue
      const lead: string[] = []; const words: string[] = []
      for (const td of Array.from(tr.cells)) {
        lead.push(cellLead(td))
        for (let s = 1; s < td.colSpan; s++) lead.push('')
        if (!td.hidden) words.push(td.querySelector('input, select') ? cellSortText(td) : td.textContent ?? '')
      }
      next.set(id, { lead, all: words.join(' ').replace(/\s+/g, ' ').toLowerCase() })
    }
    const seen = JSON.stringify([...next])
    if (seen !== cellsSeen.current) { cellsSeen.current = seen; setCells(next) }
  })
  const filterText = JSON.stringify(filter)
  const rowCount = useRef(ids.length)
  useLayoutEffect(() => {
    if (!editable) return
    const added = ids.length > rowCount.current
    rowCount.current = ids.length
    if (added && on) { setTableFilter(filterKey, NO_FILTER); setKept(null); return }
    setKept(on ? new Set(ids.filter(matches)) : null)
  }, [editable, filterText, ids.length, cells.size === 0])
  const pages = Math.max(1, Math.ceil(total / size))
  const cur = Math.min(page, pages - 1)
  const from = cur * size
  const visible = new Set(order.slice(from, from + size))

  useLayoutEffect(() => {
    if (focusRowIndex == null || !thead || !tbody) return
    const pos = order.indexOf(focusRowIndex)
    if (pos >= 0) {
      const want = Math.floor(pos / size)
      if (want !== cur) setPage(want)
    }
  }, [focusRowIndex, order, size, cur, thead, tbody])

  useLayoutEffect(() => {
    if (focusRowIndex == null || !thead || !tbody) return
    const rid = ids[focusRowIndex] ?? String(focusRowIndex)
    const tr = tbodyRef.current?.querySelector(`tr[data-rid="${CSS.escape(rid)}"]`)
    const el = tr?.querySelector<HTMLElement>('input, select, textarea')
    if (el && !el.closest('tr[hidden]')) { // a row on another page is focused once its page is showing
      el.focus()
      onFocusRowDone?.()
    }
  }, [focusRowIndex, cur, order, ids, onFocusRowDone, thead, tbody])

  useLayoutEffect(() => {
    setPage((p) => Math.min(p, Math.max(0, pages - 1)))
  }, [pages])

  if (!thead || !tbody) return <table {...rest}>{children}</table>

  const setSize = (n: number) => {
    setSavedSizeState(n); setPage(0)
    try { localStorage.setItem(SIZE_KEY, String(n)) } catch { /* ignore */ }
  }
  const cycle = (col: number) => {
    setPage(0)
    setSort((s) => (!s || s.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null))
  }

  const headRows = flat((thead.props as { children?: ReactNode }).children).filter((r) => r.type === 'tr')
  // columns that can be hidden. A table given a columnsKey names them (data-col); a wide table without one offers every named column but the fixed ones.
  const choices: (ColumnChoice & { at: number })[] = []
  for (const h of headCells) {
    const p = h.th.props as { 'data-col'?: string; 'data-col-off'?: boolean; 'data-col-fixed'?: boolean }
    if (columnsKey && p['data-col']) choices.push({ id: p['data-col'], label: h.name || p['data-col'], hiddenByDefault: !!p['data-col-off'], at: h.at })
    else if (autoColumns && h.name && !p['data-col-fixed']) choices.push({ id: h.name, label: h.name, hiddenByDefault: false, at: h.at })
  }
  const off = new Set(choices.filter((c) => !columns.shown(c)).map((c) => c.at))
  // a hidden cell stays in its row, so cell positions and sorting keys do not move
  const hideCells = (row: ReactElement, cells: ReactElement[]) => {
    let at = 0
    return cloneElement(row, undefined, ...cells.map((c) => { const i = at; at += (c.props as { colSpan?: number }).colSpan ?? 1; return off.has(i) ? cloneElement(c, { hidden: true } as object) : c }))
  }
  const change = (next: typeof filter) => { setPage(0); setTableFilter(filterKey, next) }
  const picks = headCells.filter((h) => h.name && (h.th.props as { 'data-filter'?: boolean })['data-filter'] && !off.has(h.at))
    .map((h) => ({ ...h, values: [...new Set([...cells.values()].map((c) => c.lead[h.at]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) }))

  // Hiding the sorted column clears the sort.
  const dropSort = (at: number[]) => setSort((s) => (s && at.includes(s.col) ? null : s))

  // header cells: a button that sorts. Cells with no text (a checkbox column) or a column span stay plain.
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
      } as object, <button type="button" className="thbtn" onClick={() => cycle(i)}>{label}<span className="sortmark" aria-hidden="true">{active ? (sort!.dir === 1 ? ' ▲' : ' ▼') : ' ↕'}</span></button>,
      // the "i" sits beside the sort button, never inside it
      (th.props as { 'data-info'?: string })['data-info'] ? <InfoTip id={(th.props as { 'data-info'?: string })['data-info']!} /> : null)
    })
    return off.size ? hideCells(hr, cells) : cloneElement(hr, undefined, ...cells)
  })

  const inOrder = new Set(order)
  const display = [...order, ...all.filter((i) => !inOrder.has(i)), ...[...messageRows].filter((i) => rows[i])]
  const newRows = display.map((i) => {
    const row = cloneElement(rows[i], { 'data-rid': ids[i], hidden: !messageRows.has(i) && !visible.has(i) } as object)
    return off.size && rows[i].type === 'tr' && !messageRows.has(i) ? hideCells(row, flat((rows[i].props as { children?: ReactNode }).children)) : row
  })
  const shown = total === 0 ? '0' : `${from + 1} to ${Math.min(total, from + size)}`
  const others = kids.filter((k) => k !== thead && k !== tbody)

  const pagerHidden = all.length <= hidePagerUpTo
  const pager = !pagerHidden && <div className="pager" role="group" aria-label="Table paging">
    {fixedPageSize == null
      ? <label>Rows per page{' '}
          <select value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Rows per page">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      : <span className="small">{fixedPageSize} rows per page</span>}
    <span className="muted small" role="status">{shown} of {total}</span>
    <button type="button" className="btn" onClick={() => setPage(cur - 1)} disabled={cur === 0} aria-label="Previous page">‹ Previous</button>
    <span className="small pager-page">Page {cur + 1} of {pages}</span>
    <button type="button" className="btn" onClick={() => setPage(cur + 1)} disabled={cur >= pages - 1} aria-label="Next page">Next ›</button>
  </div>
  return (
    <>
      {choices.length > 0 && <ColumnsMenu columns={choices} shown={columns.shown}
        onToggle={(c, on) => { columns.set(c.id, on); if (!on) dropSort([(c as ColumnChoice & { at: number }).at]) }}
        onShowAll={() => columns.showAll(choices)} onReset={() => { columns.reset(); dropSort(choices.filter((c) => c.hiddenByDefault).map((c) => c.at)) }} />}
      {filterable && <div className="table-filters" role="search" data-testid="table-filter">
        <div className="table-search">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" />
          </svg>
          <input type="search" aria-label="Search this table" placeholder="Search this table" value={filter.q} onChange={(e) => change({ ...filter, q: e.target.value })} />
        </div>
        {picks.map((h) => <label key={h.name} className="table-filter-field"><span>{h.name}</span>
          <select aria-label={`Filter by ${h.name}`} value={filter.picks[h.name] ?? ''} onChange={(e) => change({ ...filter, picks: { ...filter.picks, [h.name]: e.target.value } })}>
            <option value="">All</option>
            {h.values.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>)}
        {!on && pagerHidden && <span className="muted small table-row-count" data-testid="row-count">{total} rows</span>}
        {on && <><span className="small table-filter-count" role="status" data-testid="filter-count">Showing {total} of {all.length}</span><button type="button" className="btn table-filter-clear" onClick={() => change(NO_FILTER)}>Clear filters</button></>}
        {filterAction && <div className="table-filter-actions">{filterAction}</div>}
      </div>}
      {pagerPosition === 'top' && pager}
      <table {...rest} data-rows={all.length}>
        {cloneElement(thead, undefined, ...newHead)}
        {cloneElement(tbody, { ref: tbodyRef } as object, ...newRows)}
        {others}
      </table>
      {on && total === 0 && <p className="empty" data-testid="filter-none">No row matches these filters.</p>}
      {pagerPosition === 'bottom' && pager}
    </>
  )
}