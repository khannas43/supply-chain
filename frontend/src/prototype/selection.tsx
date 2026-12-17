import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_REQUIREMENT, DEFAULT_SCENARIO, DEFAULT_WEIGHTS, type DataBasis, type Dim, type PriceBasis, type Requirement, type Scenario, setDataBasis } from './data'
import { getLimit, useSettings } from './settings'

// Suppliers selected for comparison. Kept while moving between the dashboard and the comparison.
interface SelectionState {
  selected: string[]
  limit: number // the configured comparison limit (Configuration screen)
  requirement: Requirement
  setRequirement: (r: Requirement) => void
  weights: Record<Dim, number> // applied weightings (total 100)
  setWeights: (w: Record<Dim, number>) => void
  scenario: Scenario
  setScenario: (s: Scenario) => void
  priceBasis: PriceBasis // what the price score is measured against: kept with the comparison, not a shared setting
  setPriceBasis: (b: PriceBasis) => void
  dataBasis: DataBasis // whether stand-in values for products not yet delivered may enter a score: one choice for the profile, dashboard and comparison
  setDataBasis: (b: DataBasis) => void
  /** Put a set of browser-only inputs in place at once (Story mode sets what a step needs, and puts the person's own back on leaving). */
  applyInputs: (p: Partial<{ selected: string[]; requirement: Requirement; weights: Record<Dim, number>; scenario: Scenario; priceBasis: PriceBasis; dataBasis: DataBasis }>) => void
  toggle: (id: string) => void
  add: (id: string) => void
  remove: (id: string) => void
  clear: () => void
  atLimit: boolean
}

const Ctx = createContext<SelectionState | null>(null)
const KEY = 'proto.selection.v4'
// The prototype opens on the worked example: A to E plus F, which has incomplete data.
const DEFAULT = ['A', 'B', 'C', 'D', 'E', 'F']

interface Stored { selected: string[]; requirement: Requirement; weights: Record<Dim, number>; scenario: Scenario; priceBasis: PriceBasis; dataBasis: DataBasis }
function load(): Stored {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) {
      const v = JSON.parse(raw)
      if (Array.isArray(v.selected)) return { selected: v.selected, requirement: { ...DEFAULT_REQUIREMENT, ...v.requirement }, weights: { ...DEFAULT_WEIGHTS, ...v.weights }, scenario: { ...DEFAULT_SCENARIO, ...v.scenario }, priceBasis: v.priceBasis === 'median_quoted' ? 'median_quoted' : 'client', dataBasis: v.dataBasis === 'delivered_only' ? 'delivered_only' : 'demonstration' }
    }
  } catch { /* storage unavailable: use defaults */ }
  return { selected: DEFAULT, requirement: DEFAULT_REQUIREMENT, weights: DEFAULT_WEIGHTS, scenario: DEFAULT_SCENARIO, priceBasis: 'client', dataBasis: 'demonstration' }
}

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(load)
  const { comparisonLimit: limit } = useSettings()
  // set before any screen below draws, so every score on every screen is worked out on the same basis
  setDataBasis(state.dataBasis)
  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
  }, [state])

  const add = useCallback((id: string) => setState((s) => (s.selected.includes(id) || s.selected.length >= getLimit() ? s : { ...s, selected: [...s.selected, id] })), [])
  const remove = useCallback((id: string) => setState((s) => ({ ...s, selected: s.selected.filter((x) => x !== id) })), [])
  const toggle = useCallback((id: string) => setState((s) => (s.selected.includes(id) ? { ...s, selected: s.selected.filter((x) => x !== id) } : s.selected.length >= getLimit() ? s : { ...s, selected: [...s.selected, id] })), [])
  const clear = useCallback(() => setState((s) => ({ ...s, selected: [] })), [])
  const setWeights = useCallback((weights: Record<Dim, number>) => setState((s) => ({ ...s, weights })), [])
  const setScenario = useCallback((scenario: Scenario) => setState((s) => ({ ...s, scenario })), [])
  const setPriceBasis = useCallback((priceBasis: PriceBasis) => setState((s) => ({ ...s, priceBasis })), [])
  const setDataBasisChoice = useCallback((dataBasis: DataBasis) => setState((s) => ({ ...s, dataBasis })), [])
  const setRequirement = useCallback((requirement: Requirement) => setState((s) => ({ ...s, requirement })), [])
  const applyInputs = useCallback((p: Partial<Stored>) => setState((s) => ({ ...s, ...p })), [])

  return (
    <Ctx.Provider value={{ applyInputs, selected: state.selected, limit, requirement: state.requirement, setRequirement, weights: state.weights, setWeights, scenario: state.scenario, setScenario, priceBasis: state.priceBasis, setPriceBasis, dataBasis: state.dataBasis, setDataBasis: setDataBasisChoice, toggle, add, remove, clear, atLimit: state.selected.length >= limit }}>
      {children}
    </Ctx.Provider>
  )
}

export function useSelection() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSelection outside SelectionProvider')
  return v
}
