import type { ScreenId } from '../auth/roles'

// Which server-synced stores each screen reads. A screen waits for them (StoreGate) before it shows anything, so seed values never pass for real data.
// One list per store; a screen may appear in several.
export const STORE_SCREENS: Record<string, readonly string[]> = {
  review: ['MS09'],
}
export const storesFor = (screen: ScreenId | string): string[] => Object.entries(STORE_SCREENS).filter(([, ids]) => ids.includes(screen)).map(([store]) => store)
