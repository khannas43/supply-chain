import { useEffect, useState, type ReactNode } from 'react'
import { crediblMissing, hydrateCredibl, loadC09, loadExtras } from '../data/credibl/store'
import { notifyExtras } from '../data/credibl/extras'
import { notifyC09, refreshC09 } from '../data/credibl/c09'
import { setReferenceLayer } from '../prototype/reference'
import { aptReferenceLayer } from '../data/credibl/convert'
import { applyCrediblConversion } from '../prototype/packs'

/** Loads stored Credibl answers before any screen reads them. Demo builds read bundled samples; others read the API. */
export function CrediblGate({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    hydrateCredibl().then(() => {
      // C-09 and our suppliers' screenings and matches come after first paint (nothing in the demo builds), so the first screen does not wait for them
      void loadC09().then(async (got) => { if (!got) return; notifyC09(); await refreshC09() })
      void loadExtras().then((got) => { if (got.length) notifyExtras() }) // C-08, C-11 and C-12: after first paint, nothing in the demo builds
      if (!live) return
      try { setReferenceLayer(aptReferenceLayer()); applyCrediblConversion() } catch { /* missing answer: screens say so */ }
      setTick((n) => n + 1)
    })
    return () => { live = false }
  }, [])
  if (tick === 0) return <div className="empty" role="status">Loading…</div>
  const miss = crediblMissing()
  if (miss) {
    return (
      <div className="page">
        <div className="page-head"><h1>Market overview</h1></div>
        <div className="notice" role="status">No Credibl answer stored yet ({miss})</div>
      </div>
    )
  }
  return <>{children}</>
}
