import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { crediblMissing, hydrateCredibl, loadC09 } from '../data/credibl/store'
import { refreshC09 } from '../data/credibl/c09'
import { setReferenceLayer } from '../prototype/reference'
import { aptReferenceLayer } from '../data/credibl/convert'
import { applyCrediblConversion } from '../prototype/packs'

/** Loads stored Credibl answers before any screen reads them. Demo builds read bundled samples; others read the API. */
export function CrediblGate({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0)
  const [late, setLate] = useState(0) // bumps when C-09 arrives after first paint, so every screen reads it
  useEffect(() => {
    let live = true
    hydrateCredibl().then(() => {
      // C-09 and our suppliers' screenings and matches come after first paint (nothing in the demo builds), so the first screen does not wait for them
      void loadC09().then(async (got) => { if (!got) return; await refreshC09(); if (live) setLate((n) => n + 1) })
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
  return <Fragment key={late}>{children}</Fragment>
}
