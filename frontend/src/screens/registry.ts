import type { ScreenId } from '../auth/roles'

export interface ScreenDef {
  id: ScreenId
  path: string
  label: string
  purpose: string
  group: 'Product' | 'Reports' | 'Support'
  // hidden from the menu and routes while the code stays in the build
  hidden?: boolean
  // reachable by link (for example a supplier profile) but not listed in the menu
  noMenu?: boolean
}

export const SCREENS: ScreenDef[] = [
  { id: 'MS11', path: '/market', label: 'Market overview', group: 'Product', purpose: 'Tungsten supply, trade, price and country risk.' },
  { id: 'MS16', path: '/portfolio', label: 'Portfolio overview', group: 'Product', purpose: 'Your entitled commodities side by side.' },
  { id: 'MS12', path: '/suppliers', label: 'Supplier dashboard', group: 'Product', purpose: 'Every supplier with indicative ratings; select suppliers to compare.' },
  { id: 'MS04', path: '/suppliers/:id', label: 'Supplier profile', group: 'Product', purpose: 'One supplier, with the source and date behind each item.', noMenu: true },
  { id: 'MS01', path: '/requirement', label: 'Requirement', group: 'Product', purpose: 'Define the purchase and the suppliers to compare.' },
  { id: 'MS02', path: '/data', label: 'Data & quotes', group: 'Product', purpose: 'Credibl freshness and client quote upload.' },
  { id: 'MS03', path: '/comparison', label: 'Comparison', group: 'Product', purpose: 'Ranked comparison on landed cost and three risk dimensions.' },
  { id: 'MS17', path: '/saved', label: 'Saved comparisons', group: 'Product', purpose: 'Past comparisons, reopened and compared with today.' },
  { id: 'MS19', path: '/watchlist', label: 'Watchlist', group: 'Product', purpose: 'Watched suppliers and what has changed for them.' },
  { id: 'MS20', path: '/network', label: 'Supply network', group: 'Product', purpose: 'A supplier, the plants it supplies and the products they make, with the source of each link.' },
  { id: 'MS21', path: '/risk-event', label: 'Risk event and mitigation', group: 'Product', purpose: 'A labelled simulated event, its exposure, re-score and mitigation to closure.' },
  { id: 'MS05', path: '/stress', label: 'Stress test', group: 'Product', purpose: 'Re-rank under China export-licence tightening.' },
  { id: 'MS06', path: '/decision', label: 'Decision & pack', group: 'Product', purpose: 'Record the recommendation, review it and issue the pack.' },
  { id: 'S07', path: '/sources', label: 'Source health', group: 'Product', purpose: 'Source freshness, ingestion runs and quarantine.' },
  { id: 'MS08', path: '/configuration', label: 'Configuration', group: 'Support', purpose: 'Comparison limit and other settings, with a change log.' },
  { id: 'MS10', path: '/master', label: 'Supplier master', group: 'Support', purpose: 'Supplier identities, aliases and qualification.' },
  { id: 'MS13', path: '/commodities', label: 'Commodity packs', group: 'Support', purpose: 'What a commodity needs to be served, versioned and published.' },
  { id: 'MS15', path: '/taxonomy', label: 'Taxonomy and rules', group: 'Support', purpose: 'The shared risk taxonomy and the scoring rules in force.' },
  { id: 'MS14', path: '/access', label: 'Users and entitlements', group: 'Support', purpose: 'Customer commodities, and each user\'s role and scope.' },
  { id: 'MS18', path: '/audit', label: 'Audit log', group: 'Support', purpose: 'Who changed what and when.' },
  { id: 'MS09', path: '/review', label: 'Data review', group: 'Support', purpose: 'Rejected rows and unconfirmed matches.' },
]

// ---- the left menu: groups with sub-items, shown in the order that suits the signed-in persona ----
export type MenuGroupId = 'market' | 'sourcing' | 'data' | 'rules' | 'admin'
export interface MenuGroup { id: MenuGroupId; label: string; screens: ScreenId[] }

export const MENU: MenuGroup[] = [
  { id: 'market', label: 'Market and suppliers', screens: ['MS11', 'MS16', 'MS12', 'MS19', 'MS20'] },
  { id: 'sourcing', label: 'Sourcing decision', screens: ['MS01', 'MS02', 'MS03', 'MS05', 'MS21', 'MS06', 'MS17'] },
  { id: 'data', label: 'Data and quality', screens: ['S07', 'MS09', 'MS10'] },
  { id: 'rules', label: 'Rules and configuration', screens: ['MS08', 'MS15', 'MS13'] },
  { id: 'admin', label: 'Administration', screens: ['MS14', 'MS18'] },
]

// A persona is the person's main role. Someone with several roles is shown the menu of the highest one here.
export const PERSONA_PRIORITY = ['admin', 'steward', 'analyst', 'manager', 'viewer'] as const
export const PERSONA: Record<(typeof PERSONA_PRIORITY)[number], { focus: string; order: MenuGroupId[] }> = {
  admin: { focus: 'Platform administration', order: ['admin', 'rules', 'data', 'sourcing', 'market'] },
  steward: { focus: 'Data stewardship', order: ['data', 'rules', 'sourcing', 'market', 'admin'] },
  analyst: { focus: 'Sourcing and risk analysis', order: ['sourcing', 'market', 'data', 'rules', 'admin'] },
  manager: { focus: 'Procurement oversight', order: ['sourcing', 'market'] },
  viewer: { focus: 'Executive view', order: ['market', 'sourcing'] },
}
