import { useSyncExternalStore } from 'react'

// The commodity the screens are about. Tungsten has full data. Another commodity becomes available when its pack is published and the
// customer is entitled to it; it then gets an overview built from the pack alone (no code), until market data is connected.
const KEY = 'proto.commodity.v1'
const load = (): string => { try { return sessionStorage.getItem(KEY) || 'tungsten' } catch { return 'tungsten' } }
let active = load()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useActiveCommodity = () => useSyncExternalStore(subscribe, () => active)
export const setActiveCommodity = (c: string) => {
  active = c
  try { sessionStorage.setItem(KEY, c) } catch { /* ignore */ }
  listeners.forEach((l) => l())
}
export const HAS_DATA = ['tungsten']
