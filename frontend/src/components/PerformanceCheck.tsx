import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { auditRecord } from '../prototype/audit'
import { DEFAULT_REQUIREMENT, DEFAULT_WEIGHTS, SUPPLIERS, SUPPLIER_BY_ID, compare } from '../prototype/data'
import { LIMIT_MAX } from '../prototype/settings'
import { DataTable } from './DataTable'
import { formatTime } from './ui'

// NFR-07: the comparison must be ready within 3 seconds. This runs the real comparison at growing sizes on this device and shows the time
// against the target. Prototype: the data is the nine representative suppliers, copied to reach each size; the build repeats this on the
// agreed dataset and live feeds (CQ-02), which is what sets the final limit.
const TARGET_MS = 3000
const SIZES = [2, 5, 10, 15, 20, LIMIT_MAX]
const KEY = 'proto.perf.v1'
interface Run { at: string; by: string; page: number | null; rows: { n: number; ms: number }[] }
const load = (): Run | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }

function measure(n: number): number {
  const ids = Array.from({ length: n }, (_, i) => `perf-${i}`)
  ids.forEach((id, i) => { SUPPLIER_BY_ID[id] = SUPPLIERS[i % SUPPLIERS.length] })
  try {
    const times: number[] = []
    for (let r = 0; r < 15; r++) {
      const t = performance.now()
      compare(ids, DEFAULT_WEIGHTS, DEFAULT_REQUIREMENT)
      compare(ids, DEFAULT_WEIGHTS, DEFAULT_REQUIREMENT) // the page also ranks against the default weightings
      times.push(performance.now() - t)
    }
    return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]
  } finally { ids.forEach((id) => { delete SUPPLIER_BY_ID[id] }) }
}

export function PerformanceCheck() {
  const { user, can } = useAuth()
  const [run, setRun] = useState<Run | null>(load)
  const go = () => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    const r: Run = { at: new Date().toISOString(), by: user.name, page: nav ? Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd) : null, rows: SIZES.map((n) => ({ n, ms: Math.round(measure(n) * 100) / 100 })) }
    try { localStorage.setItem(KEY, JSON.stringify(r)) } catch { /* ignore */ }
    setRun(r)
    auditRecord('Performance check', 'Performance check run', `Slowest comparison ${Math.max(...r.rows.map((x) => x.ms))} ms against a ${TARGET_MS} ms target`, user.name)
  }
  const worst = run ? Math.max(...run.rows.map((x) => x.ms), run.page ?? 0) : 0
  const pass = run ? worst <= TARGET_MS : null
  return (
    <section className="card">
      <header><h2>Performance check</h2><span className="muted small">Target: ready within {TARGET_MS / 1000} seconds</span></header>
      <p className="muted small" style={{ marginTop: 0 }}>Runs the comparison on this device at each size up to the ceiling and shows how long it takes. This is the test that settles the comparison limit. Prototype: it uses the nine representative suppliers, repeated to reach each size, not live data, so the build repeats it on the agreed dataset (CQ-02).</p>
      <div className="row"><button className="btn primary" onClick={go} disabled={!can('config.edit')}>Run the check</button>{run && <span className="muted small">Last run {formatTime(run.at)} by {run.by}</span>}</div>
      {run && (
        <>
          <div className="table-wrap">
            <DataTable aria-label="Performance results">
              <thead><tr><th>Suppliers compared</th><th>Time (ms)</th><th>Share of the 3 s target</th><th>Result</th></tr></thead>
              <tbody>
                {run.rows.map((r) => <tr key={r.n}><td>{r.n}</td><td>{r.ms}</td><td>{Math.max(0.01, Math.round((r.ms / TARGET_MS) * 10000) / 100)}%</td><td><span className={`badge ${r.ms <= TARGET_MS ? 'b-ok' : 'b-bad'}`}>{r.ms <= TARGET_MS ? 'Within target' : 'Too slow'}</span></td></tr>)}
                {run.page != null && <tr><td>Page load (this visit)</td><td>{run.page}</td><td>{Math.round((run.page / TARGET_MS) * 100)}%</td><td><span className={`badge ${run.page <= TARGET_MS ? 'b-ok' : 'b-bad'}`}>{run.page <= TARGET_MS ? 'Within target' : 'Too slow'}</span></td></tr>}
              </tbody>
            </DataTable>
          </div>
          <p className={pass ? 'ok-text' : 'bad-text'} role="status" id="perf-verdict" style={{ margin: '8px 0 0' }}>
            <strong>{pass ? `Every size, up to ${LIMIT_MAX} suppliers, is within the 3-second target on this device.` : 'At least one size is over the 3-second target: lower the ceiling.'}</strong> The ceiling of {LIMIT_MAX} stays a proposal until the same check passes on live data.
          </p>
        </>
      )}
    </section>
  )
}
