import type { ScreenId } from '../auth/roles'

// Which server-synced stores each screen reads. A screen waits for them (StoreGate) before it shows anything, so seed values never pass for real data.
// One list per store; a screen may appear in several.
export const STORE_SCREENS: Record<string, readonly string[]> = {
  review: ['MS09'],
  // the supplier list, qualifications and site profiles are overlaid on the base data by the master, so every screen that shows suppliers waits for it
  master: ['MS11', 'MS16', 'MS12', 'MS04', 'MS01', 'MS02', 'MS03', 'MS17', 'MS19', 'MS20', 'MS21', 'MS05', 'MS06', 'MS10', 'MS09', 'MS15'],
  // prices, landed costs and the quote log come from the quotes store; an empty seed would read as "no file loaded" and every supplier as "No quote: indicative"
  quotes: ['MS01', 'MS02', 'MS03', 'MS05', 'MS06', 'MS08', 'MS09', 'MS17', 'MS19', 'MS21'],
  // the thresholds, weights and licence tier are applied to the scoring engine and to what a role may see; until the real ones arrive the defaults would pass for them
  settings: ['MS03', 'MS04', 'MS05', 'MS06', 'MS08', 'MS11', 'MS12', 'MS15', 'MS16', 'MS17', 'MS19', 'MS21', 'S07'],
  // only the Credibl readiness tab reads this store; the other tabs of Source health come from the server themselves
  readiness: ['S07:readiness'],
  // the draft and the issued packs; Comparison records the latest issued pack next to a saved comparison, so an empty seed would be saved as "none issued"
  decision: ['MS06', 'MS03'],
}
export const storesFor = (screen: ScreenId | string): string[] => Object.entries(STORE_SCREENS).filter(([, ids]) => ids.includes(screen)).map(([store]) => store)
