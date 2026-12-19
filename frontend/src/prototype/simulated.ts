/** Deterministic simulated suppliers for the performance check and dev e2e only. Never part of the default registry. */
import { SUPPLIERS, SUPPLIER_BY_ID, type Supplier } from './data'

const STAGES: Supplier['stage'][] = ['Producing', 'Ramp-up', 'Development', 'Exploration']
const COUNTRIES = ['Austria', 'Vietnam', 'Portugal', 'Australia', 'Germany', 'Japan', 'Spain', 'Thailand', 'Canada', 'Brazil']

const mulberry32 = (seed: number) => {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cloneBase = (): Supplier => JSON.parse(JSON.stringify(SUPPLIER_BY_ID.A))

export function buildSimulatedSuppliers(count: number): Supplier[] {
  const rand = mulberry32(20261219)
  const out: Supplier[] = []
  for (let i = 1; i <= count; i++) {
    const id = `sim-${String(i).padStart(3, '0')}`
    const s = cloneBase()
    s.id = id
    s.name = `Simulated supplier ${String(i).padStart(3, '0')}`
    s.note = 'Simulated supplier for performance and automated testing only.'
    s.country = COUNTRIES[i % COUNTRIES.length]
    s.stage = STAGES[i % STAGES.length]
    s.assetType = i % 5 === 0 ? 'Project' : i % 3 === 0 ? 'Mine' : 'Refinery'
    s.sanctions = i % 17 === 0 ? 'match' : i % 19 === 0 ? 'review' : 'clear'
    s.rmi = i % 23 === 0 ? 'not_conformant' : 'conformant'
    s.qualification = i % 29 === 0 ? 'not_qualified' : i % 11 === 0 ? 'pending' : 'qualified'
    if (i % 31 === 0) s.scores = {}
    else {
      const bump = (k: keyof typeof s.scores) => {
        const v = s.scores[k]
        if (v != null) s.scores[k] = Math.min(5, Math.max(1, Math.round((v + rand() * 2 - 1) * 10) / 10))
      }
      ;(Object.keys(s.scores) as (keyof typeof s.scores)[]).forEach(bump)
    }
    if (i % 7 === 0) s.quote = null
    if (i % 13 === 0) s.capacityT = null
    out.push(s)
  }
  return out
}

export function registerSimulatedSuppliers(count: number): string[] {
  const built = buildSimulatedSuppliers(count)
  const ids: string[] = []
  for (const s of built) {
    if (SUPPLIER_BY_ID[s.id]) continue
    SUPPLIERS.push(s)
    SUPPLIER_BY_ID[s.id] = s
    ids.push(s.id)
  }
  return ids
}

export function unregisterSimulatedSuppliers(ids: string[]) {
  for (const id of ids) {
    const i = SUPPLIERS.findIndex((s) => s.id === id)
    if (i >= 0) SUPPLIERS.splice(i, 1)
    delete SUPPLIER_BY_ID[id]
  }
}